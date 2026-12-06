use crate::models::{LocalOrder, OrderLineDetail, OrderPaymentDetail};

const ESC: u8 = 0x1b;
const GS: u8 = 0x1d;
const WIDTH: usize = 32;

pub struct ReceiptData<'a> {
    pub order: &'a LocalOrder,
    pub lines: &'a [OrderLineDetail],
    pub payments: &'a [OrderPaymentDetail],
    pub server_name: Option<&'a str>,
    pub server_reference: Option<&'a str>,
    pub outlet: &'a str,
    pub cashier: &'a str,
    pub drawer_kick: bool,
    pub fiscal_copy: bool,
}

fn ascii(value: &str) -> String {
    value
        .chars()
        .map(|ch| match ch {
            '–' | '—' => '-',
            '’' | '‘' => '\'',
            '“' | '”' => '"',
            'à' | 'á' | 'â' | 'ã' | 'ä' => 'a',
            'è' | 'é' | 'ê' | 'ë' => 'e',
            'ì' | 'í' | 'î' | 'ï' => 'i',
            'ò' | 'ó' | 'ô' | 'õ' | 'ö' => 'o',
            'ù' | 'ú' | 'û' | 'ü' => 'u',
            _ if ch.is_ascii() => ch,
            _ => '?',
        })
        .collect()
}

fn fit(value: &str, width: usize) -> String {
    let clean = ascii(value);
    if clean.chars().count() <= width {
        return clean;
    }
    clean.chars().take(width).collect()
}

fn push_text(out: &mut Vec<u8>, value: &str) {
    out.extend_from_slice(value.as_bytes());
}

fn push_line(out: &mut Vec<u8>, value: &str) {
    push_text(out, value);
    out.push(b'\n');
}

fn push_pair(out: &mut Vec<u8>, left: &str, right: &str) {
    let left = fit(left, WIDTH - 12);
    let right = fit(right, 11);
    push_line(
        out,
        &format!("{:<width$}{:>11}", left, right, width = WIDTH - 11),
    );
}

fn money(minor: i64) -> String {
    format!("{}.{:02}", minor / 100, minor.abs() % 100)
}

pub fn build_receipt(data: &ReceiptData<'_>) -> Vec<u8> {
    let mut out = Vec::new();
    out.extend_from_slice(&[ESC, b'@']);
    out.extend_from_slice(&[ESC, b'e', 0]);

    out.extend_from_slice(&[ESC, b'a', 1]);
    out.extend_from_slice(&[ESC, b'E', 1]);
    push_line(&mut out, "TitikPOS");
    push_line(&mut out, &fit(data.outlet, WIDTH));
    if data.fiscal_copy {
        out.extend_from_slice(&[ESC, b'E', 1]);
        push_line(&mut out, "*** FISCAL COPY ***");
    }
    out.extend_from_slice(&[ESC, b'E', 0]);
    push_line(
        &mut out,
        data.server_reference
            .unwrap_or(&data.order.provisional_number),
    );
    if let Some(name) = data.server_name {
        push_line(&mut out, &fit(name, WIDTH));
    } else {
        push_line(&mut out, &fit(&data.order.provisional_number, WIDTH));
    }
    push_line(&mut out, &fit(&data.order.created_at, WIDTH));
    out.extend_from_slice(&[ESC, b'a', 0]);
    push_line(&mut out, &"-".repeat(WIDTH));

    for line in data.lines {
        let label = if line.discount > 0.0 {
            format!("{} (-{}%)", line.name, line.discount as i64)
        } else {
            line.name.clone()
        };
        push_pair(
            &mut out,
            &label,
            &format!("{} x {}", line.qty as i64, money(line.total)),
        );
    }
    push_line(&mut out, &"-".repeat(WIDTH));
    push_pair(&mut out, "SUBTOTAL", &money(data.order.subtotal));
    if data.order.discount > 0 {
        push_pair(
            &mut out,
            "DISCOUNT",
            &format!("-{}", money(data.order.discount)),
        );
    }
    push_pair(&mut out, "TAX", &money(data.order.tax));
    out.extend_from_slice(&[ESC, b'E', 1]);
    push_pair(&mut out, "TOTAL", &money(data.order.total));
    out.extend_from_slice(&[ESC, b'E', 0]);

    for payment in data.payments {
        push_pair(&mut out, &payment.method, &money(payment.amount));
    }
    push_pair(&mut out, "CHANGE", &money(data.order.change));
    push_line(
        &mut out,
        &format!("Cashier: {}", fit(data.cashier, WIDTH - 9)),
    );
    push_line(&mut out, &"-".repeat(WIDTH));
    if data.fiscal_copy {
        push_line(&mut out, "Fiscal copy - reprint from synced order");
    } else if data.server_reference.is_some() {
        push_line(&mut out, "Legal receipt from Odoo");
    } else {
        push_line(&mut out, "Provisional - legal number after sync");
    }
    push_line(&mut out, "Thank you!");
    if data.drawer_kick && !data.fiscal_copy {
        out.extend_from_slice(&[ESC, b'p', 0, 25, 255]);
    }
    out.extend_from_slice(b"\n\n\n");
    out.extend_from_slice(&[GS, b'V', b'B', 0]);
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::LocalOrder;

    fn order() -> LocalOrder {
        LocalOrder {
            id: "order-1".to_string(),
            provisional_number: "PRV-1-dev-20261203-0001".to_string(),
            status: "synced".to_string(),
            subtotal: 2400000,
            discount: 0,
            tax: 264000,
            total: 2664000,
            tendered: 3000000,
            change: 336000,
            created_at: "2026-12-03 08:00:00".to_string(),
            note: String::new(),
        }
    }

    #[test]
    fn builds_escpos_receipt_bytes() {
        let order = order();
        let bytes = build_receipt(&ReceiptData {
            order: &order,
            lines: &[],
            payments: &[],
            server_name: Some("TitikPOS Dev - 000010"),
            server_reference: Some("260-1-000010"),
            outlet: "Kopi Senja",
            cashier: "Dimas",
            drawer_kick: false,
            fiscal_copy: false,
        });

        assert_eq!(&bytes[..2], &[ESC, b'@']);
        assert_eq!(&bytes[bytes.len() - 4..], &[GS, b'V', b'B', 0]);
        let text = String::from_utf8_lossy(&bytes);
        assert!(text.contains("Kopi Senja"));
        assert!(text.contains("260-1-000010"));
        assert!(text.contains("TOTAL"));
        assert!(text.contains("26640.00"));
    }

    #[test]
    fn includes_drawer_kick_when_enabled() {
        let order = order();
        let bytes = build_receipt(&ReceiptData {
            order: &order,
            lines: &[],
            payments: &[],
            server_name: None,
            server_reference: None,
            outlet: "Kopi Senja",
            cashier: "Dimas",
            drawer_kick: true,
            fiscal_copy: false,
        });
        assert!(bytes
            .windows(5)
            .any(|window| window == [ESC, b'p', 0, 25, 255]));
    }

    #[test]
    fn builds_fiscal_copy_receipt_bytes() {
        let order = order();
        let bytes = build_receipt(&ReceiptData {
            order: &order,
            lines: &[],
            payments: &[],
            server_name: Some("TitikPOS Dev - 000010"),
            server_reference: Some("260-1-000010"),
            outlet: "Kopi Senja",
            cashier: "Dimas",
            drawer_kick: true,
            fiscal_copy: true,
        });
        let text = String::from_utf8_lossy(&bytes);
        assert!(text.contains("FISCAL COPY"));
        assert!(text.contains("260-1-000010"));
        assert!(!text.contains("Provisional"));
        assert!(!bytes
            .windows(5)
            .any(|window| window == [ESC, b'p', 0, 25, 255]));
    }
}
