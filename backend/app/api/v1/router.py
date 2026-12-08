from fastapi import APIRouter

from app.api.v1.endpoints import (
    admin,
    analysis,
    architecture,
    auth,
    chat,
    health,
    impact,
    repositories,
    review_security_debt,
    tests_docs_pr,
)

api_v1_router = APIRouter()
api_v1_router.include_router(health.router)
api_v1_router.include_router(auth.router)
api_v1_router.include_router(admin.router)
api_v1_router.include_router(repositories.router)
api_v1_router.include_router(analysis.router)
api_v1_router.include_router(architecture.router)
api_v1_router.include_router(chat.router)
api_v1_router.include_router(impact.router)
api_v1_router.include_router(review_security_debt.router)
api_v1_router.include_router(tests_docs_pr.router)
