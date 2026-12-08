from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.rag.chat_service import RepositoryChatService
from app.database.session import get_db
from app.models.models import Conversation, Message, User
from app.schemas.schemas import (
    ChatMessageResponse,
    ChatRequest,
    ChatResponse,
    Citation,
    ConversationResponse,
)
from app.security.auth import get_current_user
from app.services.repo_access import (
    get_latest_completed_analysis,
    get_owned_repository,
    get_readable_repository,
)

router = APIRouter(prefix="/repositories/{repo_id}", tags=["ai-chat"])


@router.post("/chat", response_model=ChatResponse)
async def chat_with_repository(
    repo_id: str,
    payload: ChatRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ChatResponse:
    repo = await get_owned_repository(db, repo_id, current_user.id)
    analysis = await get_latest_completed_analysis(db, repo.id)
    if not analysis:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Run repository analysis before chatting so answers are grounded in indexed files.",
        )

    service = RepositoryChatService()
    result = await service.answer_question(
        db,
        repository=repo,
        analysis=analysis,
        user_id=current_user.id,
        question=payload.question,
        conversation_id=payload.conversation_id,
    )
    return ChatResponse(**result)


@router.get("/chat", response_model=list[ConversationResponse])
async def list_chat_conversations(
    repo_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ConversationResponse]:
    repo = await get_readable_repository(db, repo_id, current_user)
    conversation_query = select(Conversation).where(Conversation.repository_id == repo.id)
    if current_user.role != "admin":
        conversation_query = conversation_query.where(Conversation.user_id == current_user.id)
    conversations = (
        (
            await db.execute(
                conversation_query.order_by(Conversation.updated_at.desc()).limit(20)
            )
        )
        .scalars()
        .all()
    )

    out: list[ConversationResponse] = []
    for conv in conversations:
        msgs = (
            (
                await db.execute(
                    select(Message)
                    .where(Message.conversation_id == conv.id)
                    .order_by(Message.created_at.asc())
                )
            )
            .scalars()
            .all()
        )
        out.append(
            ConversationResponse(
                id=conv.id,
                title=conv.title,
                created_at=conv.created_at,
                updated_at=conv.updated_at,
                messages=[
                    ChatMessageResponse(
                        id=m.id,
                        role=m.role,
                        content=m.content,
                        citations=[Citation(**c) for c in (m.citations_json or [])],
                        evidence_summary=(m.metadata_json or {}).get("evidence_summary", {}),
                        created_at=m.created_at,
                    )
                    for m in msgs
                ],
            )
        )
    return out
