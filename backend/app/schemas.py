from datetime import date, datetime
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator
from pydantic.alias_generators import to_camel

Category = Literal["旅行", "出差", "探亲", "其他"]
Month = Annotated[str, Field(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")]


class VisitBase(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    province: str = Field(min_length=1, max_length=30)
    city: str = Field(default="", max_length=30)
    place: str = Field(min_length=1, max_length=50)
    visited_month: Month
    category: Category = "旅行"
    rating: Annotated[int, Field(ge=1, le=5)] | None = None
    note: str = Field(default="", max_length=2000)


class VisitCreate(VisitBase):
    city: str = Field(min_length=1, max_length=30)


class VisitUpdate(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    province: str | None = Field(default=None, min_length=1, max_length=30)
    city: str | None = Field(default=None, min_length=1, max_length=30)
    place: str | None = Field(default=None, min_length=1, max_length=50)
    visited_month: Month | None = None
    category: Category | None = None
    rating: Annotated[int, Field(ge=1, le=5)] | None = None
    note: str | None = Field(default=None, max_length=2000)


class VisitOut(VisitBase):
    id: int
    # 数据库返回 timestamptz，序列化成带时区的 ISO 8601 字符串。
    created_at: datetime
    updated_at: datetime


ReleaseNodeStatus = Literal["launch", "complete", "verify", "pending"]
ReleaseProgress = Literal["normal", "risk", "delayed"]
ReleaseItemType = Literal["development", "operations"]
ReleaseTitle = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)
]
ReleaseOwner = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)
]


class LoginRequest(BaseModel):
    password: str = Field(min_length=1, max_length=256)


class ReleaseItem(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    id: str = Field(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")
    title: ReleaseTitle
    owner: ReleaseOwner
    planned_date: date | None = None
    status: ReleaseNodeStatus = "pending"
    item_type: ReleaseItemType = "development"
    progress: ReleaseProgress = "normal"
    is_today: bool = False

    @model_validator(mode="after")
    def validate_planned_date(self) -> Self:
        if self.status == "pending" and self.planned_date is not None:
            raise ValueError("待排期事项不能填写预计日期")
        if self.status == "pending" and self.is_today:
            raise ValueError("待排期事项不能标记为当日节点")
        if self.status == "pending" and self.progress != "normal":
            raise ValueError("待排期事项不能设置风险或延期标记")
        if self.status != "pending" and self.planned_date is None:
            raise ValueError("已排期事项必须填写预计日期")
        return self


class ReleaseReportUpdate(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    items: list[ReleaseItem] = Field(max_length=200)

    @model_validator(mode="after")
    def validate_unique_ids(self) -> Self:
        ids = [item.id for item in self.items]
        if len(ids) != len(set(ids)):
            raise ValueError("需求节点 ID 不能重复")
        return self


class ReleaseReportOut(ReleaseReportUpdate):
    week_start: date
    created_at: datetime
    updated_at: datetime


class ReleaseReportSummary(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    week_start: date
    item_count: int
    updated_at: datetime


class ReleaseReportCreate(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    week_start: date
    copy_from_week: date | None = None

    @model_validator(mode="after")
    def validate_week_start(self) -> Self:
        if self.week_start.weekday() != 0:
            raise ValueError("周报日期必须是周一")
        if self.copy_from_week is not None and self.copy_from_week >= self.week_start:
            raise ValueError("只能从更早的周报复制")
        return self
