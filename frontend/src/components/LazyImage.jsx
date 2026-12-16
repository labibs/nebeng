import { useState, useRef, useEffect } from "react";

function optimizeImageUrl(src) {
  if (!src || typeof src !== "string") return src;
  // Inject Cloudinary auto-format, auto-quality, and max width if not already transformed
  if (src.includes("res.cloudinary.com/") && src.includes("/image/upload/")) {
    const [prefix, rest] = src.split("/image/upload/");
    if (rest && !rest.startsWith("f_") && !rest.startsWith("w_") && !rest.startsWith("q_")) {
      return `${prefix}/image/upload/f_auto,q_auto,w_900,c_limit/${rest}`;
    }
  }
  return src;
}

export default function LazyImageFancy({ src, alt = "", className = "" }) {
  const optimizedSrc = optimizeImageUrl(src);
  const [loaded, setLoaded] = useState(false);
  const [visible, setVisible] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!ref.current) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "400px" },
    );

    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className="relative w-full h-full overflow-hidden">
      {!loaded && (
        <div
          className="
            absolute inset-0 rounded-xl
            bg-gradient-to-br from-[#e4edff] via-[#edf3ff] to-[#e4edff]
            animate-pulse
          "
        />
      )}

      {visible && (
        <img
          src={optimizedSrc}
          alt={alt}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setLoaded(true)}
          className={`
            absolute inset-0 w-full h-full object-cover
            transition-opacity duration-200 ease-out
            ${loaded ? "opacity-100" : "opacity-0"}
            ${className}
          `}
        />
      )}
    </div>
  );
}
