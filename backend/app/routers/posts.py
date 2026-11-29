from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Comment, Like, Post, User
from ..schemas import CommentIn, CommentOut, LikeOut, PostIn, PostOut
from ..security import get_current_user

router = APIRouter(prefix="/posts", tags=["posts"])


def _post_rows(me: User):
    """One query for posts + author + counts, so listing doesn't do a query per post."""
    like_count = select(func.count()).where(Like.post_id == Post.id).correlate(Post).scalar_subquery()
    comment_count = select(func.count()).where(Comment.post_id == Post.id).correlate(Post).scalar_subquery()
    liked = select(func.count()).where(Like.post_id == Post.id, Like.user_id == me.id).correlate(Post).scalar_subquery()
    return (
        select(Post, User.name, User.avatar, like_count, comment_count, liked)
        .join(User, User.id == Post.author_id)
    )


def _post_out(row) -> PostOut:
    post, name, avatar, likes, comments, liked = row
    return PostOut(
        id=post.id, author_id=post.author_id, author_name=name, author_avatar=avatar,
        text=post.text, created_at=post.created_at,
        like_count=likes, comment_count=comments, liked_by_me=bool(liked),
    )


def _get_post_or_404(db: Session, post_id: int) -> Post:
    post = db.get(Post, post_id)
    if post is None:
        raise HTTPException(404, "Post not found")
    return post


@router.get("", response_model=list[PostOut])
def list_posts(
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    me: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = _post_rows(me).order_by(Post.created_at.desc(), Post.id.desc()).limit(limit).offset(offset)
    return [_post_out(r) for r in db.execute(q).all()]


@router.post("", response_model=PostOut, status_code=status.HTTP_201_CREATED)
def create_post(body: PostIn, me: User = Depends(get_current_user), db: Session = Depends(get_db)):
    post = Post(author_id=me.id, text=body.text)  # author always comes from the token
    db.add(post)
    db.commit()
    return _post_out(db.execute(_post_rows(me).where(Post.id == post.id)).one())


@router.delete("/{post_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_post(post_id: int, me: User = Depends(get_current_user), db: Session = Depends(get_db)):
    post = _get_post_or_404(db, post_id)
    if post.author_id != me.id:
        raise HTTPException(403, "You can only delete your own posts")
    db.execute(delete(Comment).where(Comment.post_id == post_id))
    db.execute(delete(Like).where(Like.post_id == post_id))
    db.delete(post)
    db.commit()


@router.post("/{post_id}/like", response_model=LikeOut)
def toggle_like(post_id: int, me: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _get_post_or_404(db, post_id)
    existing = db.get(Like, (post_id, me.id))
    if existing:
        db.delete(existing)
    else:
        db.add(Like(post_id=post_id, user_id=me.id))
    db.commit()
    count = db.scalar(select(func.count()).select_from(Like).where(Like.post_id == post_id))
    return LikeOut(liked=existing is None, like_count=count)


@router.get("/{post_id}/comments", response_model=list[CommentOut])
def list_comments(post_id: int, _: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _get_post_or_404(db, post_id)
    q = (
        select(Comment, User.name, User.avatar)
        .join(User, User.id == Comment.author_id)
        .where(Comment.post_id == post_id)
        .order_by(Comment.created_at, Comment.id)
    )
    return [
        CommentOut(id=c.id, author_id=c.author_id, author_name=n, author_avatar=a, text=c.text, created_at=c.created_at)
        for c, n, a in db.execute(q).all()
    ]


@router.post("/{post_id}/comments", response_model=CommentOut, status_code=status.HTTP_201_CREATED)
def add_comment(post_id: int, body: CommentIn, me: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _get_post_or_404(db, post_id)
    c = Comment(post_id=post_id, author_id=me.id, text=body.text)
    db.add(c)
    db.commit()
    db.refresh(c)
    return CommentOut(id=c.id, author_id=me.id, author_name=me.name, author_avatar=me.avatar,
                      text=c.text, created_at=c.created_at)
