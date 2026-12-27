from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session
from ..dependencies import get_db
from ..models import User
from ..schemas import Credentials
from ..security import create_access_token, get_current_user, password_hash

router = APIRouter(prefix="/api/auth", tags=["authentication"])

def auth_result(user: User):
    return {"access_token": create_access_token(user), "token_type": "bearer", "user": {"id": user.id, "email": user.email}}

@router.post("/signup", status_code=201)
def signup(body: Credentials, db: Session = Depends(get_db)):
    email = body.email.strip().lower()
    if "@" not in email or "." not in email.rsplit("@", 1)[-1]:
        raise HTTPException(422, "Enter a valid email address")
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(409, "An account with this email already exists")
    user = User(email=email, password_hash=password_hash.hash(body.password))
    db.add(user); db.commit(); db.refresh(user)
    return auth_result(user)

@router.post("/signin")
def signin(body: Credentials, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.email.strip().lower()))
    if not user or not password_hash.verify(body.password, user.password_hash):
        raise HTTPException(401, "Email or password is incorrect")
    return auth_result(user)

@router.get("/me")
def whoami(user: User = Depends(get_current_user)):
    return {"id": user.id, "email": user.email}
