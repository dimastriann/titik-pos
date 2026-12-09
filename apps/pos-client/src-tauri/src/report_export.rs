use serde_json::Value;

fn escape(value: &str) -> String {
    if value.contains(',') || value.contains('"') || value.contains('\n') || value.contains('\r') {
        format!("\"{}\"", value.replace('"', "\"\""))
    } else {
        value.to_string()
    }
}

fn push_row(out: &mut String, section: &str, label: &str, count: &str, amount: &str) {
    out.push_str(&format!(
        "{},{},{},{}\n",
        escape(section),
        escape(label),
        escape(count),
        escape(amount)
    ));
}

fn integer(value: &Value, key: &str) -> String {
    value
        .get(key)
        .and_then(Value::as_i64)
        .map(|number| number.to_string())
        .unwrap_or_default()
}

fn text<'a>(value: &'a Value, key: &str) -> &'a str {
    value.get(key).and_then(Value::as_str).unwrap_or("")
}

pub fn daily_report_csv(report: &Value) -> String {
    let mut out = String::from("\u{feff}section,label,count,amount\n");
    for (key, label) in [
        ("order_count", "orders"),
        ("sales", "sales"),
        ("discount", "discount"),
        ("tax", "tax"),
        ("total", "total"),
        ("refund_count", "refunds"),
        ("void_count", "voids"),
        ("void_total", "void_total"),
        ("needs_review_count", "needs_review"),
        ("pending_count", "pending"),
        ("synced_count", "synced"),
    ] {
        let metric = integer(report, key);
        if key.ends_with("_count") || key == "order_count" {
            push_row(&mut out, "summary", label, &metric, "");
        } else {
            push_row(&mut out, "summary", label, "", &metric);
        }
    }

    if let Some(payments) = report.get("payments").and_then(Value::as_array) {
        for payment in payments {
            push_row(
                &mut out,
                "payment",
                text(payment, "method"),
                &integer(payment, "count"),
                &integer(payment, "amount"),
            );
        }
    }

    if let Some(products) = report.get("products").and_then(Value::as_array) {
        for product in products {
            let qty = product
                .get("qty")
                .and_then(Value::as_f64)
                .unwrap_or_default()
                .to_string();
            push_row(
                &mut out,
                "product",
                text(product, "name"),
                &qty,
                &integer(product, "total"),
            );
        }
    }

    out
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::daily_report_csv;

    #[test]
    fn exports_summary_payments_and_escaped_products() {
        let report = json!({
            "order_count": 2,
            "sales": 2400000,
            "discount": 0,
            "tax": 264000,
            "total": 2664000,
            "refund_count": 0,
            "void_count": 1,
            "void_total": 50000,
            "needs_review_count": 0,
            "pending_count": 1,
            "synced_count": 1,
            "payments": [{"method": "cash", "amount": 2664000, "count": 2}],
            "products": [{"name": "Kopi, Susu", "qty": 2.0, "total": 2664000}]
        });

        let csv = daily_report_csv(&report);

        assert!(csv.starts_with('\u{feff}'));
        assert!(csv.contains("summary,sales,,2400000"));
        assert!(csv.contains("summary,voids,1,"));
        assert!(csv.contains("payment,cash,2,2664000"));
        assert!(csv.contains("product,\"Kopi, Susu\",2,2664000"));
    }
}
