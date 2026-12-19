from contextvars import ContextVar
from uuid import UUID, uuid4

from django.utils.deprecation import MiddlewareMixin

correlation_id = ContextVar("correlation_id", default="-")


class CorrelationIdFilter:
    def filter(self, record):
        record.correlation_id = correlation_id.get()
        request = getattr(record, "request", None)
        if record.correlation_id == "-" and request is not None:
            record.correlation_id = getattr(request, "correlation_id", "-")
        return True


class CorrelationIdMiddleware(MiddlewareMixin):
    def process_request(self, request):
        candidate = request.headers.get("X-Correlation-ID", "")
        try:
            request.correlation_id = str(UUID(candidate))
        except (ValueError, AttributeError):
            request.correlation_id = str(uuid4())
        request._correlation_token = correlation_id.set(request.correlation_id)

    def process_response(self, request, response):
        response["X-Correlation-ID"] = getattr(request, "correlation_id", str(uuid4()))
        token = getattr(request, "_correlation_token", None)
        if token is not None:
            correlation_id.reset(token)
        return response
