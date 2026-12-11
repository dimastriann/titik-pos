{
    "name": "TitikPOS Sync API",
    "version": "20.0.1.3.0",
    "author": "TitikPOS",
    "category": "Point of Sale",
    "summary": "Canonical /api/v1 for the TitikPOS client",
    "depends": ["point_of_sale"],
    "data": [
        "security/ir.access.csv",
        "views/pos_sync_device_views.xml",
        "views/pos_sync_coupon_views.xml",
    ],
    "installable": True,
    "application": False,
    "license": "LGPL-3",
}
