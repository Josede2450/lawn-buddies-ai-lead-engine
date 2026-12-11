"""FastAPI application entrypoint."""
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError

from app.api import appointments, auth, capture, dashboard, discovery, leads, operations, settings_routes
from app.core.config import get_settings
from app.core.database import create_all
from app.services import worker

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("lead_engine")


@asynccontextmanager
async def lifespan(_: FastAPI):
    create_all()
    if get_settings().enable_worker:
        worker.start()
    yield
    worker.stop()


def create_app() -> FastAPI:
    s = get_settings()
    app = FastAPI(
        title="Lawn Buddies — AI Lead Engine API",
        version="1.0.0",
        description="Prototype API. All data is synthetic. Management endpoints require authentication.",
        lifespan=lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=s.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Content-Type", "Authorization", "X-Requested-With"],
    )

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        return response

    @app.exception_handler(SQLAlchemyError)
    async def db_error(_: Request, exc: SQLAlchemyError):
        log.error("Database error: %s", exc.__class__.__name__)
        return JSONResponse(status_code=500, content={"detail": "A database error occurred. Please retry."})

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, exc: RequestValidationError):
        # Return field-level messages without echoing submitted values back.
        errors = [{"field": ".".join(str(p) for p in e["loc"][1:]), "message": e["msg"]} for e in exc.errors()]
        return JSONResponse(status_code=422, content={"detail": "Invalid input", "errors": errors})

    @app.exception_handler(Exception)
    async def unhandled(_: Request, exc: Exception):
        log.exception("Unhandled error")
        return JSONResponse(status_code=500, content={"detail": "Internal server error"})

    for r in (auth.router, capture.public, capture.staff, leads.router, discovery.router, dashboard.router,
              appointments.router, operations.router, settings_routes.router, settings_routes.eval_router):
        app.include_router(r)
    return app


app = create_app()
