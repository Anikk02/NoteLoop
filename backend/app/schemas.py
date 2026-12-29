from pydantic import BaseModel, Field

class Credentials(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(default="", max_length=160)
    course_of_study: str = Field(default="", max_length=160)
    country: str = Field(default="US", pattern="^(US|IN)$")
    occupation: str = Field(default="Student", max_length=80)
    preferred_language: str = Field(default="en", pattern="^(en|hi|bn)$")

class PasswordChange(BaseModel):
    current_password: str = Field(min_length=8, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)

class ProfileUpdate(BaseModel):
    full_name: str = Field(default="", max_length=160)
    course_of_study: str = Field(default="", max_length=160)
    country: str = Field(pattern="^(US|IN)$")
    occupation: str = Field(default="Student", max_length=80)
    preferred_language: str = Field(default="en", pattern="^(en|hi|bn)$")

class ChatRequest(BaseModel):
    document_id: str
    question: str = Field(min_length=1, max_length=12000)
