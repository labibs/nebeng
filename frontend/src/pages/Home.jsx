import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useUser } from "@clerk/clerk-react";
import { useClerk } from "@clerk/clerk-react";
import { apiFetch } from "../lib/apiClient";
import { useCachedFetch } from "../lib/useCachedFetch";
import LoadingLogo from "../components/LoadingLogo";
import PostCard from "../components/PostCard";
import PostCardSkeleton from "../components/PostCardSkeleton";
import { Swiper, SwiperSlide } from "swiper/react";
import { Navigation, Mousewheel, Keyboard } from "swiper/modules";
import { Bike, Car, Bus, Train, Plane, Search, X, Loader2 } from "lucide-react";
import Slider from "rc-slider";
import "rc-slider/assets/index.css";
import SearchModal from "../components/common/SearchModal";
import AiFeedAssistant, { AgentAvatar } from "../components/feed/AiFeedAssistant";
import { useLanguage } from "../lib/LanguageContext";

// Import CSS Swiper
import "swiper/css";
import "swiper/css/navigation";
import Profile from "./Profile";

export default function Home() {
  const { t, language } = useLanguage();
  const numberLocale = language === "en" ? "en-US" : "id-ID";
  const { user, isLoaded } = useUser();
  const { signOut } = useClerk();

  // Cached fetch — shows cached posts instantly, refreshes in background
  const {
    data: posts,
    loading,
    refresh: refreshPosts,
  } = useCachedFetch("/posts");
  const [activeTab, setActiveTab] = useState("semua");
  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);
  const [isAiFeedOpen, setIsAiFeedOpen] = useState(false);
  const [isAiBubbleExpanded, setIsAiBubbleExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const [isSyncingUser, setIsSyncingUser] = useState(false);
  const [feeRange, setFeeRange] = useState([0, 1000000]); // default: 0 - 1.000.000
  const [isTopHeaderVisible, setIsTopHeaderVisible] = useState(true);
  const [prevScrollPos, setPrevScrollPos] = useState(0);
  const prevScrollY = useRef(0);
  const touchStartY = useRef(0);
  const [dateFilterMode, setDateFilterMode] = useState("all"); // 'all', 'today', 'tomorrow', 'thisWeek', 'thisMonth', 'custom'
  const [customDate, setCustomDate] = useState(""); // format YYYY-MM-DD
  const [armadaFilter, setArmadaFilter] = useState("all");
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);

  useEffect(() => {
    let expandTimer;
    let collapseTimer;

    const scheduleCycle = () => {
      expandTimer = setTimeout(() => {
        setIsAiBubbleExpanded(true);
        collapseTimer = setTimeout(() => {
          setIsAiBubbleExpanded(false);
          scheduleCycle();
        }, 2000);
      }, 3000);
    };

    scheduleCycle();
    return () => {
      clearTimeout(expandTimer);
      clearTimeout(collapseTimer);
    };
  }, []);

  // ----- Pull-to-refresh state -----
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const pullStartY = useRef(0);
  const isPulling = useRef(false);
  const PULL_THRESHOLD = 70; // px jarak tarik minimal untuk trigger refresh
  const PULL_MAX = 120; // batas visual jarak tarik

  useEffect(() => {
    const handleScroll = () => {
      const currentScrollY = window.scrollY;

      // Selalu tampilkan kalau sudah di paling atas
      if (currentScrollY <= 10) {
        // 10px tolerance
        setIsTopHeaderVisible(true);
        prevScrollY.current = currentScrollY;
        return;
      }

      // Hide kalau scroll down, show kalau scroll up
      if (currentScrollY > prevScrollY.current + 10) {
        // threshold 10px biar tidak terlalu sensitif
        setIsTopHeaderVisible(false);
      } else if (currentScrollY < prevScrollY.current - 10) {
        setIsTopHeaderVisible(true);
      }

      prevScrollY.current = currentScrollY;
    };

    // Touch events untuk mobile swipe (lebih responsif)
    const handleTouchStart = (e) => {
      touchStartY.current = e.touches[0].clientY;
    };

    const handleTouchMove = (e) => {
      if (!touchStartY.current) return;

      const currentTouchY = e.touches[0].clientY;
      const deltaY = touchStartY.current - currentTouchY; // positif = swipe down

      // Kalau swipe down cukup jauh, langsung hide
      if (deltaY > 30) {
        setIsTopHeaderVisible(false);
      }
      // Kalau swipe up cukup jauh, show
      else if (deltaY < -30) {
        setIsTopHeaderVisible(true);
      }
    };

    // Pasang listener
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("touchstart", handleTouchStart, { passive: true });
    window.addEventListener("touchmove", handleTouchMove, { passive: true });

    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("touchstart", handleTouchStart);
      window.removeEventListener("touchmove", handleTouchMove);
    };
  }, []);

  // Sync user data dengan Supabase
  useEffect(() => {
    if (!user || isSyncingUser) return;

    const syncUserToBackend = async () => {
      setIsSyncingUser(true);

      try {
        await apiFetch("/users/sync", {
          method: "POST",
          body: JSON.stringify({
            clerk_id: user.id,
            name:
              user.fullName ||
              user.username ||
              user.primaryEmailAddress?.emailAddress.split("@")[0] ||
              "User",
            avatar_url: user.imageUrl,
          }),
        });
      } catch (error) {
        console.error(error);
      } finally {
        setIsSyncingUser(false);
      }
    };

    syncUserToBackend();
  }, [user]); // ← Tetap hanya [user], karena isSyncingUser cuma guard

  // ----- Pull-to-refresh handlers -----
  const handleRefresh = useCallback(async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await refreshPosts();
    } catch (error) {
      console.error("Error refreshing posts:", error);
    } finally {
      setIsRefreshing(false);
      setPullDistance(0);
    }
  }, [isRefreshing, refreshPosts]);

  const handlePullStart = useCallback(
    (e) => {
      // Hanya mulai pull kalau halaman benar-benar di posisi paling atas
      if (window.scrollY > 0 || isRefreshing) return;
      pullStartY.current = e.touches[0].clientY;
      isPulling.current = true;
    },
    [isRefreshing],
  );

  const handlePullMove = useCallback(
    (e) => {
      if (!isPulling.current || isRefreshing) return;

      const currentY = e.touches[0].clientY;
      const delta = currentY - pullStartY.current;

      if (delta <= 0) {
        setPullDistance(0);
        return;
      }

      // Efek "karet" — makin ditarik makin berat geraknya
      const resisted = Math.min(delta * 0.5, PULL_MAX);
      setPullDistance(resisted);
    },
    [isRefreshing],
  );

  const handlePullEnd = useCallback(() => {
    if (!isPulling.current) return;
    isPulling.current = false;

    if (pullDistance >= PULL_THRESHOLD) {
      handleRefresh();
    } else {
      setPullDistance(0);
    }
  }, [pullDistance, handleRefresh]);

  const MIN = 0;
  const MAX = 1000000;
  const STEP = 10000;

  const formatFee = (val) => {
    if (val === MIN && feeRange[1] === MAX) return t("Semua");
    if (val === MIN) return `Rp ${val.toLocaleString(numberLocale)}`;
    return `Rp ${val.toLocaleString(numberLocale)}`;
  };

  const formatRange = () => {
    const [min, max] = feeRange;
    if (min === MIN && max === MAX) return t("Semua");
    if (min === MIN) return `${t("Maks")} Rp ${max.toLocaleString(numberLocale)}`;
    if (max === MAX) return `${t("Min")} Rp ${min.toLocaleString(numberLocale)}`;
    return `Rp ${min.toLocaleString(numberLocale)} - Rp ${max.toLocaleString(numberLocale)}`;
  };

  const filteredPosts = useMemo(() => (posts || []).filter((post) => {
    // Tab filter
    if (activeTab !== "semua") {
      const target = activeTab === "titip" ? "titip" : "bawa";
      if (post.type !== target) return false;
    }

    // Search filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const fields = [
        post.from_city,
        post.to_city,
        post.item_description,
        post.description,
      ];

      if (!fields.some((f) => f?.toLowerCase().includes(q))) return false;
    }

    // Fee filter
    if (post.fee < feeRange[0] || post.fee > feeRange[1]) return false;

    // Armada filter
    if (armadaFilter !== "all" && post.armada !== armadaFilter) return false;

    // Date filter
    if (dateFilterMode === "all") return true;
    if (!post.travel_date) return false;

    const postDate = new Date(post.travel_date);
    if (isNaN(postDate)) return false;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);

    const startOfWeek = new Date(today);
    startOfWeek.setDate(
      today.getDate() - today.getDay() + (today.getDay() === 0 ? -6 : 1),
    );

    const endOfWeek = new Date(startOfWeek);
    endOfWeek.setDate(startOfWeek.getDate() + 6);

    switch (dateFilterMode) {
      case "today":
        return postDate.toDateString() === today.toDateString();
      case "tomorrow":
        return postDate.toDateString() === tomorrow.toDateString();
      case "thisWeek":
        return postDate >= startOfWeek && postDate <= endOfWeek;
      case "custom":
        return customDate
          ? postDate.toDateString() === new Date(customDate).toDateString()
          : true;
      default:
        return true;
    }
  }), [posts, activeTab, searchQuery, feeRange, armadaFilter, dateFilterMode, customDate]);

  // Tab options

  const tabOptions = [
    { id: "semua", label: t("Semua") },
    { id: "titip", label: t("Mau Titip") },
    { id: "bawa", label: t("Bisa Bawa") },
  ];

  // User menu items
  const userMenuItems = [
    { label: t("Profil Saya"), href: "/profile" },
    { label: t("Buat Post Baru"), href: "/create-post" },
  ];

  return (
    <div
      className={`absolute inset-0 ${loading ? "bg-transparent" : "bg-black"} text-base-content flex flex-col items-center overflow-hidden`}
      onTouchStart={handlePullStart}
      onTouchMove={handlePullMove}
      onTouchEnd={handlePullEnd}
    >
      {/* Pull-to-refresh indicator */}
      <div
        className="fixed left-0 right-0 z-40 flex justify-center pointer-events-none transition-opacity"
        style={{
          top: `calc(env(safe-area-inset-top) + 8px)`,
          opacity: pullDistance > 5 || isRefreshing ? 1 : 0,
          transform: `translateY(${Math.min(pullDistance, PULL_MAX) - PULL_MAX}px)`,
        }}
      >
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white shadow-md">
          <Loader2
            size={18}
            className="text-[#4e73df]"
            style={{
              animation: isRefreshing ? "spin 0.8s linear infinite" : "none",
              transform: isRefreshing
                ? undefined
                : `rotate(${Math.min((pullDistance / PULL_THRESHOLD) * 180, 180)}deg)`,
            }}
          />
        </div>
      </div>

      {/* Fixed Top Header - Logo + Search + Profile */}
      <header
        className={`fixed top-0 left-0 right-0 z-50 transition-transform duration-500 ease-out pt-[env(safe-area-inset-top)] ${
          isTopHeaderVisible ? "translate-y-0" : "-translate-y-full"
        }`}
      >
        <div className="navbar px-5 py-4">
          {/* Logo */}
          <div className="flex-1">
            <img
              src="/pwa-64x64.png"
              alt="Numpak"
              className="w-11 h-11 object-cover mb-2"
            />
          </div>

          {/* Right side actions */}
          <div className="flex items-center gap-4">
            {/* Search button */}
            <button
              onClick={() => setIsSearchModalOpen(true)}
              className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-50 bg-white shadow-[0_12px_28px_rgba(82,109,181,0.15)] transition-transform active:scale-95 relative"
              aria-label={t("Search")}
            >
              <Search size={20} className="text-[#4e73df]" />
              {searchQuery && (
                <span className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-rose-500 border-2 border-white" />
              )}
            </button>

            {/* User profile dropdown */}
            {isLoaded ? (
              user ? (
                <div className="dropdown dropdown-end">
                  <label
                    tabIndex={0}
                    className="btn btn-ghost btn-circle avatar"
                  >
                    <div className="w-11 rounded-full ring ring-primary ring-offset-base-100 ring-offset-2">
                      <img
                        src={user.imageUrl}
                        alt={user.fullName || "User"}
                        className="object-cover"
                      />
                    </div>
                  </label>

                  <div
                    tabIndex={0}
                    className="dropdown-content mt-4 z-[1] w-72 rounded-2xl shadow-xl border border-base-300 bg-base-100/95 backdrop-blur-md overflow-hidden"
                  >
                    <div className="absolute -top-2 right-4 w-4 h-4 bg-base-100/95 backdrop-blur-md border-t border-l border-base-300 rotate-45" />
                    <Profile />
                  </div>
                </div>
              ) : null
            ) : (
              <div className="skeleton w-11 h-11 rounded-full" />
            )}
          </div>
        </div>
      </header>

      {/* Spacer untuk fixed header */}

      {!isAiFeedOpen && (
        <div className="fixed right-4 bottom-[112px] z-40 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsAiFeedOpen(true)}
            aria-label={t("Ngobrol untuk cari jasa")}
            className="rounded-full transition hover:-translate-y-0.5 active:scale-95"
          >
            <AgentAvatar className="h-12 w-12 shadow-[0_4px_12px_rgba(78,80,190,0.18)]" />
          </button>
          <div className={`overflow-hidden transition-all duration-300 ease-out ${isAiBubbleExpanded ? "max-w-48 opacity-100" : "max-w-0 opacity-0"}`}>
            <div
              aria-hidden={!isAiBubbleExpanded}
              className="whitespace-nowrap rounded-full border border-white/80 bg-gradient-to-r from-violet-600 to-blue-600 py-2.5 pl-4 pr-4 text-left text-white shadow-[0_4px_12px_rgba(78,80,190,0.18)]"
            >
              <span className="block text-[13px] font-bold">{t("Butuh bantuan?")}</span>
              <span className="block text-[10px] text-white/80">{t("Yuk, ngobrol")}</span>
            </div>
          </div>
        </div>
      )}

      <SearchModal
        isOpen={isSearchModalOpen}
        onClose={() => setIsSearchModalOpen(false)}
        value={searchQuery}
        onChange={setSearchQuery}
        placeholder={t("Cari kota, barang & postingan...")}
      >
        <div className="flex-1 overflow-y-auto px-1 py-3 space-y-3 max-h-[60vh]">
          {/* Tabs */}
          <div className="flex justify-center">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-100 bg-white p-1.5 shadow-sm">
              {tabOptions.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`
                    rounded-full px-4 py-2 text-[11px] font-semibold transition-all duration-300 capitalize
                    ${
                      activeTab === tab.id
                        ? "bg-gradient-to-r from-[#4e73df] to-[#6c8ef8] text-white shadow-md"
                        : "text-slate-400 hover:text-[#4e73df] hover:bg-slate-50"
                    }
                  `}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Filter Armada */}
          <div className="space-y-2 rounded-[24px] border border-slate-100 bg-slate-50/50 p-3">
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
              {[
                { id: "all", label: t("Semua"), icon: null },
                { id: "motor", label: t("Motor"), icon: Bike },
                { id: "mobil", label: t("Mobil"), icon: Car },
                { id: "bus", label: t("Bus"), icon: Bus },
                { id: "kereta", label: t("Kereta"), icon: Train },
              ].map((option) => {
                const Icon = option.icon;
                return (
                  <button
                    key={option.id}
                    onClick={() => setArmadaFilter(option.id)}
                    className={`
                      rounded-full px-4 py-2 text-[11px] font-semibold transition-all duration-300
                      whitespace-nowrap flex-shrink-0 flex items-center gap-2
                      ${
                        armadaFilter === option.id
                          ? "bg-[#4e73df] text-white shadow-sm"
                          : "bg-white text-slate-400 border border-slate-100 hover:text-[#4e73df]"
                      }
                    `}
                  >
                    {Icon && <Icon size={14} />}
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Filter Tanggal */}
          <div className="space-y-2 rounded-[24px] border border-slate-100 bg-slate-50/50 p-3">
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
              {[
                { id: "all", label: t("Semua Tanggal") },
                { id: "today", label: t("Hari Ini") },
                { id: "tomorrow", label: t("Besok") },
                { id: "thisWeek", label: t("Minggu Ini") },
              ].map((option) => (
                <button
                  key={option.id}
                  onClick={() => {
                    setDateFilterMode(option.id);
                    setCustomDate("");
                  }}
                  className={`
                    rounded-full px-4 py-2 text-[11px] font-semibold transition-all duration-300
                    whitespace-nowrap flex-shrink-0
                    ${
                      dateFilterMode === option.id
                        ? "bg-[#4e73df] text-white shadow-sm"
                        : "bg-white text-slate-400 border border-slate-100 hover:text-[#4e73df]"
                    }
                  `}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 mt-1">
              <input
                type="datetime-local"
                value={customDate}
                onChange={(e) => {
                  setCustomDate(e.target.value);
                  setDateFilterMode("custom");
                }}
                className="input input-sm flex-1 h-9 rounded-full border-slate-100 bg-white text-[11px] font-semibold text-slate-600 focus:outline-none focus:border-[#4e73df]"
              />
            </div>
          </div>

          {/* Fee Slider */}
          <div className="space-y-2.5 rounded-[24px] border border-slate-100 bg-slate-50/50 px-4 py-3">
            <div className="flex justify-between text-[11px] font-bold text-slate-600">
              <span>{t("Ongkos Fee")}</span>
              <span className="text-[#4e73df]">{formatRange()}</span>
            </div>
            <div className="px-1 py-1">
              <Slider
                range
                min={MIN}
                max={MAX}
                step={STEP}
                value={feeRange}
                onChange={setFeeRange}
                allowCross={false}
              />
            </div>
            <div className="flex justify-between text-[9px] text-slate-400">
              <span>Rp 0</span>
              <span>Rp 1,000,000</span>
            </div>
          </div>

          <button
            onClick={() => setIsSearchModalOpen(false)}
            className="w-full h-12 rounded-2xl bg-[#4e73df] text-white text-[14px] font-bold shadow-lg shadow-blue-200 active:scale-[0.98] transition-transform mt-2"
          >
            {t("Terapkan Filter")}
          </button>
        </div>
      </SearchModal>

      {isAiFeedOpen && (
        <AiFeedAssistant
          posts={posts || []}
          onBack={() => setIsAiFeedOpen(false)}
        />
      )}

      <main
        className={`absolute inset-0 w-full h-full overflow-hidden ${loading ? "bg-transparent" : "bg-black"}`}
        style={{
          transform:
            pullDistance > 0 ? `translateY(${pullDistance}px)` : undefined,
          transition: pullDistance === 0 ? "transform 0.3s ease-out" : "none",
        }}
      >
        {/* Content */}
        {loading ? (
          <div className="flex h-full items-center justify-center">
            <LoadingLogo size="w-16 h-16" className="text-white" />
          </div>
        ) : filteredPosts.length > 0 ? (
          <Swiper
            direction="vertical"
            slidesPerView={1}
            spaceBetween={0}
            mousewheel={{ forceToAxis: true }}
            keyboard={true}
            modules={[Mousewheel, Keyboard]}
            className="h-full w-full"
            speed={450}
            allowTouchMove={true}
            onSlideChange={(swiper) => setActiveSlideIndex(swiper.activeIndex)}
          >
            {filteredPosts.map((post, index) => (
              <SwiperSlide key={post.id}>
                {Math.abs(index - activeSlideIndex) <= 2 ? (
                  <PostCard post={post} />
                ) : (
                  <div className="w-full h-full bg-black" />
                )}
              </SwiperSlide>
            ))}
          </Swiper>
        ) : (
          <div className="flex h-full items-center justify-center">
            <p className="text-xl text-white/60">
              {searchQuery ? t("Tidak ada post yang cocok") : t("Belum ada posts")}
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
