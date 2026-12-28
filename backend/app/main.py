from contextlib import asynccontextmanager
from datetime import date
from typing import AsyncIterator

import psycopg
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from psycopg_pool import PoolTimeout

from . import auth, db
from .schemas import (
    LoginRequest,
    ReleaseReportCreate,
    ReleaseReportOut,
    ReleaseReportSummary,
    ReleaseReportUpdate,
    VisitCreate,
    VisitOut,
    VisitUpdate,
)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    auth.ensure_configured()
    db.open_pool()
    try:
        db.check_ready()
        yield
    finally:
        db.close_pool()


app = FastAPI(title="人生轨迹地图 API", lifespan=lifespan)


@app.middleware("http")
async def require_unlock(request: Request, call_next):
    path = request.url.path
    if request.method == "OPTIONS" or auth.is_public_path(path):
        return await call_next(request)
    if not auth.verify_session_token(request.cookies.get(auth.COOKIE_NAME)):
        return JSONResponse(
            status_code=401,
            content={"detail": "请先解锁"},
            headers={"Cache-Control": "no-store"},
        )
    return await call_next(request)


@app.get("/api/auth/status")
def auth_status(request: Request) -> JSONResponse:
    return JSONResponse(
        {"authenticated": auth.verify_session_token(request.cookies.get(auth.COOKIE_NAME))},
        headers={"Cache-Control": "no-store"},
    )


@app.post("/api/auth/login", status_code=204)
async def login(payload: LoginRequest, request: Request) -> Response:
    client_id = request.client.host if request.client else "unknown"
    retry_after = auth.retry_after_seconds(client_id)
    if retry_after:
        return JSONResponse(
            status_code=429,
            content={"detail": "尝试次数过多，请稍后再试"},
            headers={
                "Cache-Control": "no-store",
                "Retry-After": str(retry_after),
            },
        )
    if not auth.password_matches(payload.password):
        auth.record_failure(client_id)
        return JSONResponse(
            status_code=401,
            content={"detail": "密码错误"},
            headers={"Cache-Control": "no-store"},
        )

    auth.clear_failures(client_id)
    response = Response(status_code=204, headers={"Cache-Control": "no-store"})
    auth.set_session_cookie(response)
    return response


@app.post("/api/auth/logout", status_code=204)
def logout() -> Response:
    response = Response(status_code=204, headers={"Cache-Control": "no-store"})
    auth.clear_session_cookie(response)
    return response


@app.exception_handler(psycopg.OperationalError)
@app.exception_handler(PoolTimeout)
async def database_unavailable(
    _: Request, __: Exception
) -> JSONResponse:
    """隧道断开、池耗尽或数据库重启时返回 503，而不是抛成 500。"""
    return JSONResponse(
        status_code=503, content={"detail": "数据库暂时不可用，请稍后重试"}
    )


@app.get("/api/visits", response_model=list[VisitOut])
def list_visits() -> list[dict]:
    return db.list_visits()


@app.post("/api/visits", response_model=VisitOut, status_code=201)
def create_visit(payload: VisitCreate) -> dict:
    return db.create_visit(payload.model_dump())


@app.patch("/api/visits/{visit_id}", response_model=VisitOut)
def update_visit(visit_id: int, payload: VisitUpdate) -> dict:
    values = payload.model_dump(exclude_unset=True)
    # 其余字段不允许被显式置空，只有评分可以清空。
    values = {
        key: value
        for key, value in values.items()
        if value is not None or key == "rating"
    }
    visit = db.update_visit(visit_id, values)
    if visit is None:
        raise HTTPException(status_code=404, detail="记录不存在")
    return visit


@app.delete("/api/visits/{visit_id}", status_code=204)
def delete_visit(visit_id: int) -> Response:
    if not db.delete_visit(visit_id):
        raise HTTPException(status_code=404, detail="记录不存在")
    return Response(status_code=204)


@app.get("/api/release-reports", response_model=list[ReleaseReportSummary])
def list_release_reports() -> list[dict]:
    return db.list_release_reports()


@app.get("/api/release-reports/{week_start}", response_model=ReleaseReportOut)
def get_release_report(week_start: date) -> dict:
    report = db.get_release_report(week_start)
    if report is None:
        raise HTTPException(status_code=404, detail="该周报表不存在")
    return report


@app.post("/api/release-reports", response_model=ReleaseReportOut, status_code=201)
def create_release_report(payload: ReleaseReportCreate) -> dict:
    items: list[dict] = []
    if payload.copy_from_week is not None:
        source = db.get_release_report(payload.copy_from_week)
        if source is None:
            raise HTTPException(status_code=404, detail="要复制的历史周报不存在")
        items = source["items"]

    report = db.create_release_report(payload.week_start, items)
    if report is None:
        raise HTTPException(status_code=409, detail="该周报表已存在")
    return report


@app.put("/api/release-reports/{week_start}", response_model=ReleaseReportOut)
def save_release_report(
    week_start: date, payload: ReleaseReportUpdate
) -> dict:
    items = [item.model_dump(mode="json") for item in payload.items]
    report = db.save_release_report(week_start, items)
    if report is None:
        raise HTTPException(status_code=404, detail="该周报表不存在")
    return report


@app.delete("/api/release-reports/{week_start}", status_code=204)
def delete_release_report(week_start: date) -> Response:
    if not db.delete_release_report(week_start):
        raise HTTPException(status_code=404, detail="该周报表不存在")
    return Response(status_code=204)
