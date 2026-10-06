#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Nền Finder 700×520 pt, @144 dpi. Mẫu branding được Boss chốt 16–17/09.
Bốn item là icon Finder thật: giữ nền trống tại tọa độ đã khai trong make-dmg.sh.
Chừa 30 pt đáy cho máy bật Path Bar; tên file do Finder vẽ, không vẽ lặp.
"""
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageFilter

GOC = Path(__file__).resolve().parent.parent  # app/
RA = GOC / "src-tauri" / "dmg-background.png"

# SỐ BẢN ĐỌC TỪ tauri.conf.json, KHÔNG GÕ CỨNG (28/08 — trước đó phụ đề đóng đinh «2.0» và
# Đại ca cầm DMG 2.9 mà nền vẫn nói 2.0). Rút còn X.Y như tên volume/DMG trong make-dmg.sh;
# make-dmg.sh từ nay SINH LẠI nền mỗi lượt đóng gói để số này luôn tươi.
_VER_DAY = json.loads((GOC / "src-tauri" / "tauri.conf.json").read_text("utf-8"))["version"]
VER = ".".join(_VER_DAY.split(".")[:2])

# ── Hình học (điểm/pt — nhân 2 khi vẽ) ────────────────────────────────────────
NOI_DUNG_W = 700
NOI_DUNG_H = 520          # vùng NỘI DUNG; cửa sổ cao hơn đúng TITLE_H
TITLE_H = 28              # thanh tiêu đề Finder (kiểm bằng ảnh chụp thật, xem docstring)

# Tâm ô icon. Finder vẽ nhãn tên file NGAY DƯỚI icon (~+52pt với icon 96), nên mọi chú thích
# của mình phải xuống thấp hơn nữa, và phải NẰM ĐÚNG CỘT của mục nó nói tới.
ICON_TREN_Y = 242
ICON_DUOI_Y = 420
COT_TRAI_X = 180
COT_PHAI_X = 510
LE_DAY_AN_TOAN = 30       # 30pt cuối chỉ được có nền trơn — xem điểm 3 của docstring
# Finder vẽ nhãn tên file khoảng chừng này bên dưới toạ độ icon — ĐO trên ảnh chụp thật, và
# CHỈ LÀ ƯỚC LƯỢNG: tên dài thì nó xuống hai dòng, tên ngắn thì một. Vì con số này không nắm
# chắc được, KHÔNG viết chữ gì vào vùng đó nữa (xem điểm 4 docstring).
NHAN_FINDER_DY = 60

# Token của giao diện sáng; Finder vẽ nhãn icon màu tối trên vùng này.
NEN = (242, 244, 247)
KHU_CHINH = (255, 255, 255)
KHU_PHU = (234, 236, 240)
VIEN_KHU = (228, 231, 236)
INK = (16, 24, 40)
NHAT = (71, 84, 103)
MO = (102, 112, 133)
BRAND = (21, 112, 239)

W, H = NOI_DUNG_W * 2, NOI_DUNG_H * 2


def font(co_pt: int, dam: bool = False) -> ImageFont.FreeTypeFont:
    """Helvetica Neue của hệ — đủ dấu tiếng Việt; index 0 thường, 1 đậm (đo thật trên máy này)."""
    return ImageFont.truetype("/System/Library/Fonts/HelveticaNeue.ttc", co_pt * 2, index=1 if dam else 0)


def giua(d: ImageDraw.ImageDraw, cx: float, cy: float, chu: str, f, mau) -> None:
    box = d.textbbox((0, 0), chu, font=f)
    d.text((cx * 2 - (box[2] - box[0]) / 2, cy * 2 - (box[3] - box[1]) / 2 - box[1]), chu, font=f, fill=mau)


def trai(d: ImageDraw.ImageDraw, x: float, cy: float, chu: str, f, mau) -> None:
    box = d.textbbox((0, 0), chu, font=f)
    d.text((x * 2, cy * 2 - (box[3] - box[1]) / 2 - box[1]), chu, font=f, fill=mau)


# Art nền riêng; phần giao diện/tên phiên bản được render bằng font thật mỗi lần build.
im = Image.open(GOC.parent / "assets/dmg-sky-backdrop.png").convert("RGBA").resize((W, H), Image.Resampling.LANCZOS)

def card(box, radius=18, opacity=205, shadow=True):
    global im
    coords = tuple(int(v*2) for v in box)
    if shadow:
        layer=Image.new("RGBA",(W,H)); pen=ImageDraw.Draw(layer)
        shifted=(coords[0],coords[1]+9,coords[2],coords[3]+9)
        pen.rounded_rectangle(shifted,radius=radius*2,fill=(77,143,196,24))
        im=Image.alpha_composite(im,layer.filter(ImageFilter.GaussianBlur(11)))
    layer=Image.new("RGBA",(W,H));pen=ImageDraw.Draw(layer)
    pen.rounded_rectangle(coords,radius=radius*2,fill=(255,255,255,opacity),outline=(255,255,255,250),width=2)
    im=Image.alpha_composite(im,layer)

# Header gần mẫu: logo lớn, chữ navy, khẩu hiệu nhẹ, nhóm workspace có icon nét.
logo=Image.open(GOC/'src-tauri/icons/icon.png').convert('RGBA')
logo.thumbnail((158,158),Image.Resampling.LANCZOS)
im.alpha_composite(logo,(64,32))
d=ImageDraw.Draw(im)
trai(d,122,38,"SKY Engine",font(31,True),(5,20,43))
trai(d,123,72,"Từ ý tưởng đến thành phẩm.",font(15),(81,102,133))
# Hai nhóm chữ là asset viết tay theo mẫu, không dùng font thư pháp cổ điển.
lettering=Image.open(GOC.parent/'assets/dmg-lettering.png').convert('RGBA')
lw,lh=lettering.size
create=lettering.crop((0,0,lw,lh//2))
create=create.crop(create.getbbox()).resize((286,132),Image.Resampling.LANCZOS)
im.alpha_composite(create,(1028,42))
d=ImageDraw.Draw(im)
d.rounded_rectangle((646*2,10*2,686*2,29*2),radius=18,fill=(233,241,249,255))
giua(d,666,19,f"v{VER}",font(9,True),(90,118,150))

# Dùng đúng bộ Lucide của app, render tại 2×; nét tròn và hình học đồng nhất.
for i,(x,label) in enumerate(zip((122,238,354,470),("Fast Cut","Retouch","Download","MiniMax"))):
    card((x,96,x+106,123),radius=14,opacity=200)
    symbol=Image.open(GOC.parent/f'assets/dmg-workspace-{i}.png').convert('RGBA').resize((52,52),Image.Resampling.LANCZOS)
    im.alpha_composite(symbol,((x+11)*2,96*2))
    d=ImageDraw.Draw(im);trai(d,x+43,109,label,font(10),(60,84,118))

# Cài đặt: khoảng giữa dành cho hai item Finder 80 pt và mũi tên sáng.
card((18,138,682,329),radius=17,opacity=190)
d=ImageDraw.Draw(im)
giua(d,350,160,"Bắt đầu cùng SKY Engine",font(18,True),(8,25,48))
giua(d,350,183,"Kéo SKY Engine.app vào Applications để cài đặt.",font(12),(81,102,133))
ideas=lettering.crop((0,lh//2,lw,lh))
ideas=ideas.crop(ideas.getbbox()).resize((170,112),Image.Resampling.LANCZOS)
im.alpha_composite(ideas,(74,422))
d=ImageDraw.Draw(im)
# Sóng mềm lót sát chân card, cắt trong biên bo; không che tên file.
layer=Image.new('RGBA',(W,H));pen=ImageDraw.Draw(layer)
def curve(p0,p1,p2,p3):
    return [tuple((1-t)**3*p0[i]+3*(1-t)**2*t*p1[i]+3*(1-t)*t*t*p2[i]+t**3*p3[i] for i in (0,1)) for t in [j/100 for j in range(101)]]
points=curve((18,284),(82,250),(109,328),(325,329))+[(18,329)]
pen.polygon([(x*2,y*2) for x,y in points],fill=(148,207,249,64))
pen.ellipse((626*2,274*2,687*2,339*2),fill=(255,235,94,78))
points=curve((516,329),(588,329),(608,270),(674,329))+[(516,329)]
pen.polygon([(x*2,y*2) for x,y in points],fill=(121,194,246,71))
mask=Image.new('L',(W,H));ImageDraw.Draw(mask).rounded_rectangle((36,276,1364,658),radius=34,fill=255)
layer.putalpha(Image.composite(layer.getchannel('A'),Image.new('L',(W,H)),mask))
im=Image.alpha_composite(im,layer);d=ImageDraw.Draw(im)
for i in range(3):
    cx=287+i*11;d.ellipse((cx*2-3,242*2-3,cx*2+3,242*2+3),fill=(183,219,254))
for x in range(319*2,414*2):
    k=(x-638)/190;d.line(((x,242*2-2),(x,242*2+2)),fill=(round(168-99*k),round(213-52*k),253),width=1)
d.line(((402*2,231*2),(414*2,242*2),(402*2,253*2)),fill=(69,161,253),width=7,joint='curve')
giua(d,350,280,"D R A G   T O   I N S T A L L",font(7),(137,171,211))
for yy,word in ((216,'S A M E'),(230,'H I G H E R'),(244,'F U R T H E R')):
    trai(d,612,yy,word,font(6),(156,189,222))

# Hai item hỗ trợ đặt bên trái card, mô tả bên phải. Tên file vẫn do Finder vẽ.
card((18,339,682,488),radius=17,opacity=145)
d=ImageDraw.Draw(im)
trai(d,54,357,"Chuẩn bị cho phiên sáng tạo đầu tiên",font(13,True),(19,38,67))
trai(d,54,377,"Python 3.12 cho Retouch  ·  Hướng dẫn bắt đầu",font(10),(89,112,143))
card((29,393,340,486),radius=13,opacity=208)
card((351,393,671,486),radius=13,opacity=208)
d=ImageDraw.Draw(im)
trai(d,172,421,"Retouch sẵn sàng",font(12,True),(24,43,70))
trai(d,172,441,"Cài Python một lần",font(10),(103,128,159))
trai(d,507,421,"Bắt đầu sáng tạo",font(12,True),(24,43,70))
trai(d,507,441,"Hướng dẫn nhanh",font(10),(103,128,159))
im=im.convert('RGB')

thap_nhat = ICON_DUOI_Y + NHAN_FINDER_DY   # nhãn tên file của Finder, thứ thấp nhất trong cửa sổ
if thap_nhat > NOI_DUNG_H - LE_DAY_AN_TOAN:
    raise SystemExit(
        f"Nhãn tên file hàng dưới rơi vào khoảng {thap_nhat}pt, vượt lề an toàn "
        f"{NOI_DUNG_H - LE_DAY_AN_TOAN}pt — máy có path bar sẽ cắt mất nó. Kéo hai hàng icon lên."
    )

im.save(RA, dpi=(144, 144))
print(f"OK {RA} {im.size} @144dpi · vùng nội dung {NOI_DUNG_W}x{NOI_DUNG_H}pt "
      f"→ bounds cửa sổ phải cao {NOI_DUNG_H + TITLE_H}pt")
