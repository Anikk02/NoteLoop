from pydantic import BaseModel, Field

class Credentials(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=8, max_length=128)

class ChatRequest(BaseModel):
    document_id: str
    question: str = Field(min_length=1, max_length=12000)
