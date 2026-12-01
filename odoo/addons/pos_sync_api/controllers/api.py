import logging

from odoo import http
from odoo.http import request

_logger = logging.getLogger(__name__)


class TitikPOSApi(http.Controller):
    @http.route(
        "/api/v1/health",
        type="http",
        auth="none",
        methods=["GET"],
        csrf=False,
        save_session=False,
    )
    def health(self, **kwargs):
        return request.make_json_response(
            {
                "status": "ok",
                "service": "pos_sync_api",
                "version": "20.0.1.0.0",
            }
        )
