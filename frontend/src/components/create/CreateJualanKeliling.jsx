import { useState, useRef } from "react";
import { apiFetch } from "../../lib/apiClient";
import { invalidateCache } from "../../lib/useCachedFetch";
import { uploadPostImage } from "../../lib/uploadPostImage";
import LocationPicker from "./LocationPicker";
import { ArrowLeft } from "lucide-react";
import SlideToPosting from "./SlideToPosting";
import { useLanguage } from "../../lib/LanguageContext";

export default function CreateJualanKeliling({ onBack, initialData }) {
  const { t } = useLanguage();
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(initialData?.photoUrl || null);
  const fileRef = useRef(null);

  const [form, setForm] = useState({
    item_description: initialData?.item_description || "",
    description: initialData?.description || "",
    price: initialData?.price || "",
    fee: initialData?.fee || "",
    travel_date: initialData?.travel_date || "",
    armada: initialData?.armada || "motor",
    route_description: initialData?.route_description || "",
  });

  const [fromLocation, setFromLocation] = useState(
    initialData?.fromLocation || null,
  );
  const [toLocation, setToLocation] = useState(initialData?.toLocation || null);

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
          type: "keliling",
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
      return false;
    }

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
                {t("Jualan Keliling")}
              </h3>
              <p className="text-xs opacity-70">
                {t("Pantau rute penjual & pesan sebelum sampai")}
              </p>
            </div>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto space-y-4 pb-20">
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
                  {t("+ Upload foto yang mau ditampilkan di beranda")}
                </span>
              )}
            </div>

            {/* Divider */}
            <div className="border-t border-white/10" />

            {/* TEXTAREA — untuk jalur & jadwal keliling */}
            <p className="text-xs opacity-60 px-4 mb-1">{t("Jalur & jadwal keliling (wajib)")}</p>
            <textarea
              placeholder={t("Contoh: Muter dari Ciputat → Pamulang → Serpong tiap Senin-Jumat jam 15.00–18.00")}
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
          <LocationPicker
            label={t("Berangkat dari mana ?")}
            value={fromLocation}
            onSelect={setFromLocation}
          />
          <LocationPicker
            label={t("Sampai mana ?")}
            value={toLocation}
            onSelect={setToLocation}
          />


          {/* Jualan apa */}
          <div className="rounded-2xl border bg-white/70 dark:bg-white/5 px-4 py-3">
            <p className="text-xs opacity-60 mb-1">{t("Jualan apa hari ini?")}</p>
            <textarea
              placeholder={t("Contoh: Somay Ikan, Batagor, dll")}
              value={form.item_description}
              onChange={(e) =>
                setForm({ ...form, item_description: e.target.value })
              }
              className="w-full bg-transparent resize-none
                            text-sm font-semibold placeholder:font-normal
                            focus:outline-none"
              rows={2}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            {/* Harga produk */}
            <div className="rounded-2xl border bg-white/70 dark:bg-white/5 px-4 py-3">
              <p className="text-xs opacity-60 mb-1">
                {t("Harga produk (rata-rata)")}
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

            {/* Ongkir */}
            <div className="rounded-2xl border bg-white/70 dark:bg-white/5 px-4 py-3">
              <p className="text-xs opacity-60 mb-1">{t("Ongkir (jika ada)")}</p>

              <div className="flex items-center gap-1">
                <span className="text-sm opacity-60">Rp</span>
                <input
                  type="text"
                  placeholder="0"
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

          <div className="grid grid-cols-2 gap-3">
            {/* Tanggal jemput */}
            <div className="rounded-2xl border bg-white/70 dark:bg-white/5 px-4 py-3">
              <p className="text-xs opacity-60 mb-1">
                {t("Mulai keliling jam berapa?")}
              </p>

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
              <p className="text-xs opacity-60 mb-1">{t("Jualan pakai apa?")}</p>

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
