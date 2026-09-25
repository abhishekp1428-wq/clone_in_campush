"""Media dependencies (the store, URL signing and the worker live on app.state)."""

from __future__ import annotations

from typing import Annotated

from fastapi import Depends, Request

from app.infra.storage import ObjectStorage
from app.modules.media.service import MediaUrls
from app.modules.media.worker import MediaProcessor


def get_storage(request: Request) -> ObjectStorage:
    storage: ObjectStorage = request.app.state.media_storage
    return storage


def get_media_urls(request: Request) -> MediaUrls:
    urls: MediaUrls = request.app.state.media_urls
    return urls


def get_media_processor(request: Request) -> MediaProcessor:
    processor: MediaProcessor = request.app.state.media_processor
    return processor


StorageDep = Annotated[ObjectStorage, Depends(get_storage)]
MediaUrlsDep = Annotated[MediaUrls, Depends(get_media_urls)]
MediaProcessorDep = Annotated[MediaProcessor, Depends(get_media_processor)]
