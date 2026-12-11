from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.serializers import user_out
from app.core.config import get_settings
from app.core.database import get_db
from app.models import User
from app.security.deps import get_current_user
from app.security.passwords import DUMMY_HASH, verify_password
from app.security.rate_limit import client_key, limiter
from app.security.tokens import create_access_token
from app.services import audit

router = APIRouter(prefix="/api/auth", tags=["auth"])


class LoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=200)


@router.post("/login")
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)) -> dict:
    s = get_settings()
    limiter.check(client_key(request, "login"), s.login_rate_limit_per_minute)
    user = db.scalar(select(User).where(User.email == body.email.strip().lower()))
    ok = verify_password(body.password, user.password_hash if user else DUMMY_HASH)
    if not user or not ok or not user.is_active:
        audit.log(db, "login_failed", entity_type="user")
        db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    token = create_access_token(user.id, user.role)
    response.set_cookie(
        s.cookie_name, token, httponly=True, samesite="strict", secure=s.cookie_secure,
        max_age=s.access_token_minutes * 60, path="/",
    )
    audit.log(db, "login_success", user_id=user.id, entity_type="user", entity_id=user.id)
    db.commit()
    return {"user": user_out(user), "access_token": token, "token_type": "bearer"}


@router.post("/logout")
def logout(response: Response, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> dict:
    response.delete_cookie(get_settings().cookie_name, path="/")
    audit.log(db, "logout", user_id=user.id, entity_type="user", entity_id=user.id)
    db.commit()
    return {"ok": True}


@router.get("/session")
def session(request: Request, db: Session = Depends(get_db)) -> dict:
    """Who is signed in, for the public page. Signed out is a normal answer (user: null), not an error."""
    try:
        return {"user": user_out(get_current_user(request, db))}
    except HTTPException:
        return {"user": None}


@router.get("/me")
def me(user: User = Depends(get_current_user)) -> dict:
    return user_out(user)
