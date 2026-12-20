"""Build the small companion font for the lock screen only.

Run from the project root with Python, fonttools and brotli. Read only
public UI strings. Never include vault contents in a distributed font.
"""
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

fonts = Path("public/fonts")
text = (
    "拾光正在推开拾光的门…这里还没有收藏任何记忆。拾光暂时打不开，请稍后再试重试"
    "拾起每一帧有你的光请输入口令进入正在开启…先输入口令出了点问题，请再试一次口令不对"
    "本地记住的口令已失效，请重新输入口令"
)
font = TTFont(fonts / "lxgw-wenkai-regular.woff2", recalcTimestamp=False)
options = subset.Options(name_IDs=["*"], name_languages=["*"])
builder = subset.Subsetter(options=options)
builder.populate(text=text, unicodes=range(32, 127))
builder.subset(font)
for record in font["name"].names:
    if record.nameID in (1, 3, 4, 6, 16):
        name = "ShiguangCover-Regular" if record.nameID == 6 else "Shiguang Cover"
        record.string = name.encode(record.getEncoding())
font.save(fonts / "shiguang-cover.woff2")
