import { useState, useRef } from "react";
import { apiFetch } from "../../lib/apiClient";
import { invalidateCache } from "../../lib/useCachedFetch";
import { uploadPostImage } from "../../lib/uploadPostImage";
import LocationPicker from "./LocationPicker";
import { ArrowLeft } from "lucide-react";
import SlideToPosting from "./SlideToPosting";
import MarketPicker from "./MarketPicker";
import { useLanguage } from "../../lib/LanguageContext";

export default function CreateNitipBelikan({ onBack, initialData }) {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState("manual"); // manual | market
  const [marketItem, setMarketItem] = useState(null);
  const [showMarket, setShowMarket] = useState(false);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(initialData?.photoUrl || null);
  const fileRef = useRef(null);

  const [form, setForm] = useState({
    item_description: initialData?.item_description || "",
    description: "",
    price: initialData?.price || "",
    fee: "",
    travel_date: "",
    armada: "motor",
  });

  const [fromLocation, setFromLocation] = useState(
    initialData?.fromLocation || null,
  );
  const [toLocation, setToLocation] = useState(null);

  const handleImage = (e) => {
    const selectedFile = e.target.files[0];
    if (!selectedFile) return;

    setPreview(URL.createObjectURL(selectedFile));
    setFile(selectedFile);
  };

  const submit = async () => {
    if (!fromLocation || !toLocation) {
      alert(t("Pilih lokasi asal dan tujuan!"));
      return false;
    }

    if (!form.item_description || !form.price || !form.fee) {
      alert(t("Lengkapi semua field!"));
      return false;
    }

    setLoading(true);

    try {
      let photoUrl = initialData?.photoUrl || null;
      if (file) {
        photoUrl = await uploadPostImage(file, {
          format: "webp",
          quality: 0.75,
          width: 1024,
        });
      }

      await apiFetch('/posts', {
        method: 'POST',
        body: JSON.stringify({
          type: "nitip_belikan",
          armada: form.armada,
          from_city: fromLocation.address,
          to_city: toLocation.address,
          from_lat: fromLocation.lat,
          from_lng: fromLocation.lng,
          to_lat: toLocation.lat,
          to_lng: toLocation.lng,
          travel_date: form.travel_date || null,
          item_description: form.item_description,
          price: Number(form.price),
          fee: Number(form.fee),
          item_photo: photoUrl,
          description: form.description,
          status: "open",
          location: toLocation.address,
        }),
      });
      invalidateCache("/posts");
    } catch (err) {
      console.error(err);
      alert(`Gagal menyimpan postingan: ${err.message || "Terjadi kesalahan"}`);
      setLoading(false);
      return false;
    }

    setLoading(false);
    onBack();
    return true;
  };

  const formatRupiah = (value) => {
    if (!value) return "";
    return new Intl.NumberFormat("id-ID").format(value);
  };

  return (
    <>
      <div className="fixed inset-0 flex flex-col mb-2 pt-6 px-4 pb-2">
        <div className="shrink-0">
          <div className="pointer-events-auto flex items-start gap-3 mb-5">
            <button
              onClick={onBack}
              className="bg-white rounded-full p-3 shadow-lg text-black"
            >
              <ArrowLeft size={20} />
            </button>

            <div className="flex flex-col">
              <h3 className="text-base font-semibold leading-tight">
                {t("Nitip Beliin")}
              </h3>
              <p className="text-xs opacity-70">
                {t("Posting barang yang kamu mau, biar ketemu orang searah yang bisa sekalian beliin.")}
              </p>
            </div>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto space-y-4 pb-20">
          {/* Bawain apa */}
          <div className="relative overflow-hidden rounded-2xl border bg-white/70 dark:bg-white/5">
            <div
              className={`flex w-[200%] transition-transform duration-300 ease-out
                  ${mode === "market" ? "-translate-x-1/2" : "translate-x-0"}
                `}
            >
              {/* ===== MODE MANUAL ===== */}
              <div className="w-1/2 px-4 py-3">
                <p className="text-xs opacity-60 mb-1">{t("Mau nitip beli apa?")}</p>

                <textarea
                  placeholder={t("Ketik manual, contoh : Mie Ayam Adipala")}
                  value={form.item_description}
                  onChange={(e) =>
                    setForm({ ...form, item_description: e.target.value })
                  }
                  rows={2}
                  className="w-full bg-transparent resize-none
                              text-sm font-semibold placeholder:font-normal
                              focus:outline-none"
                />

                {/* <button
                    type="button"
                    onClick={() => setMode("market")}
                    className="mt-2 text-xs text-emerald-600 hover:underline"
                  >
                    Cari dan ambil dari market →
                  </button> */}
              </div>

              {/* ===== MODE MARKET ===== */}
              <div className="w-1/2 px-4 py-3">
                <p className="text-xs opacity-60 mb-2">{t("Dipilih dari Market")}</p>

                {marketItem ? (
                  <div className="text-sm font-semibold">{marketItem.name}</div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowMarket(true)}
                    className="btn btn-sm btn-outline w-full"
                  >
                    {t("Pilih dari Market")}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setMode("manual")}
                  className="mt-2 text-xs opacity-60 hover:underline"
                >
                  {t("← Ketik manual")}
                </button>
              </div>
            </div>
            <MarketPicker
              open={showMarket}
              onClose={() => setShowMarket(false)}
              onSelect={(item) => {
                setMarketItem(item);
                setForm({ ...form, item_description: item.name });
                setMode("market");
              }}
            />
          </div>
          <div
            className="rounded-2xl border-dashed border-2
                        overflow-hidden
                        hover:bg-emerald-50 dark:hover:bg-white/5 transition"
          >
            {/* AREA FOTO */}
            <div
              className="relative h-40 cursor-pointer flex items-center justify-center"
              onClick={() => fileRef.current.click()}
            >
              {preview ? (
                <img
                  src={preview}
                  className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                />
              ) : (
                <span className="text-sm opacity-60 px-6 text-center">
                  {t("+ Upload foto barang yang mau kamu beli, nantinya akan tampil diberanda")}
                </span>
              )}
            </div>

            {/* Divider */}
            <div className="border-t border-white/10" />

            {/* TEXTAREA (AMAN) */}
            <textarea
              placeholder={t("Utarakan maksudmu di sini...")}
              value={form.description}
              onChange={(e) =>
                setForm({ ...form, description: e.target.value })
              }
              rows={2}
              className="w-full bg-transparent resize-none
                          px-4 py-3 text-sm
                          focus:outline-none placeholder:opacity-60"
            />
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={handleImage}
          />
          <div className="grid grid-cols-2 gap-3">
            {/* Harga barang */}
            <div className="rounded-2xl border bg-white/70 dark:bg-white/5 px-4 py-3">
              <p className="text-xs opacity-60 mb-1">
                {t("Harga barangnya kisaran berapa ?")}
              </p>
              <div className="flex items-center gap-1">
                <span className="text-sm opacity-60">Rp</span>
                <input
                  type="text"
                  placeholder="10.000"
                  value={formatRupiah(form.price)}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/\D/g, "");
                    setForm({ ...form, price: raw });
                  }}
                  className="w-full bg-transparent
                              text-sm font-semibold
                              placeholder:font-normal
                              focus:outline-none"
                />
              </div>
            </div>

            {/* Ongkos jastip */}
            <div className="rounded-2xl border bg-white/70 dark:bg-white/5 px-4 py-3">
              <p className="text-xs opacity-60 mb-1">
                {t("Mau ngasi ongkos berapa ?")}
              </p>

              <div className="flex items-center gap-1">
                <span className="text-sm opacity-60">Rp</span>
                <input
                  type="text"
                  placeholder="10.000"
                  value={formatRupiah(form.fee)}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/\D/g, "");
                    setForm({ ...form, fee: raw });
                  }}
                  className="w-full bg-transparent
                              text-sm font-semibold
                              placeholder:font-normal
                              focus:outline-none"
                />
              </div>
            </div>
          </div>
          <LocationPicker
            label={t("Outletnya dimana ?")}
            value={fromLocation}
            onSelect={setFromLocation}
          />
          <LocationPicker
            label={t("Dianter kemana ?")}
            value={toLocation}
            onSelect={setToLocation}
          />
          <div className="grid grid-cols-2 gap-3">
            {/* Tanggal jemput */}
            <div className="rounded-2xl border bg-white/70 dark:bg-white/5 px-4 py-3">
              <p className="text-xs opacity-60 mb-1">{t("Mau dianter kapan?")}</p>

              <input
                type="datetime-local"
                value={form.travel_date}
                onChange={(e) =>
                  setForm({ ...form, travel_date: e.target.value })
                }
                className="w-full bg-transparent
                            text-sm font-semibold
                            focus:outline-none"
              />
            </div>

            {/* Armada */}
            <div className="rounded-2xl border bg-white/70 dark:bg-white/5 px-4 py-3">
              <p className="text-xs opacity-60 mb-1">{t("Mau dianter pakai apa?")}</p>

              <select
                value={form.armada}
                onChange={(e) => setForm({ ...form, armada: e.target.value })}
                className="w-full bg-transparent
                            text-sm font-semibold
                            focus:outline-none"
              >
                <option value="motor">{t("Motor")}</option>
                <option value="mobil">{t("Mobil")}</option>
                {/* <option value="bus">Bus</option>
                  <option value="kereta">Kereta</option> */}
              </select>
            </div>
          </div>
          <SlideToPosting onComplete={submit} />
        </div>
      </div>
    </>
  );
}
