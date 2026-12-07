CUSTOMERS = [
    ("Sari Melati", "0812-3456-7890", "sari.melati@example.test"),
    ("Budi Santoso", "0813-8877-1122", "budi.santoso@example.test"),
    ("Maya Putri", "0857-2211-9090", "maya.putri@example.test"),
    ("Andi Wijaya", "0821-4455-6677", "andi.wijaya@example.test"),
    ("Dewi Lestari", "0819-7788-3344", "dewi.lestari@example.test"),
    ("Rizky Pratama", "0812-9000-1122", "rizky.pratama@example.test"),
    ("Nabila Putri", "0858-1234-5566", "nabila.putri@example.test"),
    ("Agus Setiawan", "0822-7788-9900", "agus.setiawan@example.test"),
    ("Intan Permata", "0813-4567-8899", "intan.permata@example.test"),
    ("Fajar Nugroho", "0857-6655-4433", "fajar.nugroho@example.test"),
]

Partner = env["res.partner"].with_context(active_test=False)
company = env.company
created = 0
updated = 0

for name, phone, email in CUSTOMERS:
    partner = Partner.search([("email", "=", email)], limit=1)
    vals = {
        "name": name,
        "phone": phone,
        "email": email,
        "customer_rank": 1,
        "company_id": company.id,
        "active": True,
    }
    if partner:
        partner.write(vals)
        updated += 1
    else:
        Partner.create(vals)
        created += 1

env.cr.commit()
print(f"TitikPOS demo customers: {created} created, {updated} updated")
