/**
 * TỈ LỆ ẢNH (naturalWidth/naturalHeight) của một URL — cho Inspector biết trần hiệu dụng của
 * slider «Image size» (FC-07, 22/08). VideoPlayer có cache <Image> riêng trong vòng vẽ; Inspector
 * không với tới được, và một cú nạp ảnh thứ hai từ cache trình duyệt là rẻ hơn nhiều so với kéo
 * ref qua ba tầng component. `null` khi chưa nạp / không nạp nổi / môi trường không có Image.
 */
import { useEffect, useState } from 'react';

export function useImageAspect(
  url: string | null | undefined,
  /**
   * `'video'` cho B-roll (FC-2 mũi B7, 11/09). Cùng hook chứ không phải hook thứ hai: nó trả lời
   * ĐÚNG một câu hỏi («tỉ lệ khung của file này»), và trần bề ngang mà Inspector tính từ câu
   * trả lời ấy là CÙNG một luật cho ảnh và cho B-roll. Hai hook là hai chỗ để một ngày ai đó nới
   * trần ở một bên.
   */
  kieu: 'image' | 'video' = 'image',
): number | null {
  const [aspect, setAspect] = useState<number | null>(null);
  useEffect(() => {
    setAspect(null);
    if (!url) return;
    let alive = true;

    if (kieu === 'video') {
      if (typeof document === 'undefined') return;
      const el = document.createElement('video');
      el.muted = true;
      el.preload = 'metadata';
      el.onloadedmetadata = () => {
        if (alive && el.videoWidth > 0 && el.videoHeight > 0) setAspect(el.videoWidth / el.videoHeight);
      };
      el.src = url;
      return () => {
        alive = false;
        // Thả bộ giải mã — `preload='metadata'` vẫn mở một cái, và Inspector đổi overlay liên tục.
        el.removeAttribute('src');
        el.load();
      };
    }

    if (typeof Image === 'undefined') return;
    const img = new Image();
    img.onload = () => {
      if (alive && img.naturalWidth > 0 && img.naturalHeight > 0) {
        setAspect(img.naturalWidth / img.naturalHeight);
      }
    };
    img.src = url;
    return () => {
      alive = false;
    };
  }, [url, kieu]);
  return aspect;
}
