from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session
from ..dependencies import get_db
from ..models import StudyProgram, User
from ..schemas import Credentials, PasswordChange, ProfileUpdate
from ..security import create_access_token, get_current_user, password_hash

router = APIRouter(prefix="/api/auth", tags=["authentication"])

def auth_result(user: User):
    return {"access_token": create_access_token(user), "token_type": "bearer", "user": user_profile(user)}

def user_profile(user: User):
    return {"id": user.id, "email": user.email, "full_name": user.full_name, "course_of_study": user.course_of_study, "country": user.country, "occupation": user.occupation, "preferred_language": user.preferred_language or "en"}

@router.post("/signup", status_code=201)
def signup(body: Credentials, db: Session = Depends(get_db)):
    email = body.email.strip().lower()
    if "@" not in email or "." not in email.rsplit("@", 1)[-1]:
        raise HTTPException(422, "Enter a valid email address")
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(409, "An account with this email already exists")
    user = User(email=email, password_hash=password_hash.hash(body.password), full_name=body.full_name.strip(), course_of_study=body.course_of_study.strip(), country=body.country, occupation=body.occupation.strip() or "Student", preferred_language=body.preferred_language)
    db.add(user); db.flush()
    if body.course_of_study.strip():
        db.add(StudyProgram(owner_id=user.id, name=body.course_of_study.strip(), country=body.country))
    db.commit(); db.refresh(user)
    return auth_result(user)

@router.post("/signin")
def signin(body: Credentials, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.email.strip().lower()))
    if not user or not password_hash.verify(body.password, user.password_hash):
        raise HTTPException(401, "Email or password is incorrect")
    return auth_result(user)

@router.get("/me")
def whoami(user: User = Depends(get_current_user)):
    return user_profile(user)

@router.patch("/profile")
def update_profile(body: ProfileUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    user.full_name = body.full_name.strip(); user.course_of_study = body.course_of_study.strip(); user.country = body.country; user.occupation = body.occupation.strip() or "Student"; user.preferred_language = body.preferred_language
    primary_program = db.scalar(select(StudyProgram).where(StudyProgram.owner_id == user.id).order_by(StudyProgram.created_at.asc()))
    if body.course_of_study.strip():
        if primary_program:
            primary_program.name = body.course_of_study.strip(); primary_program.country = body.country
        else:
            db.add(StudyProgram(owner_id=user.id, name=body.course_of_study.strip(), country=body.country))
    db.commit(); db.refresh(user)
    return user_profile(user)

@router.post("/password")
def change_password(body: PasswordChange, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if not password_hash.verify(body.current_password, user.password_hash):
        raise HTTPException(400, "Current password is incorrect")
    user.password_hash = password_hash.hash(body.new_password)
    db.commit()
    return {"status": "password updated"}
