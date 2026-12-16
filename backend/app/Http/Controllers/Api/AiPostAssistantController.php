<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class AiPostAssistantController extends Controller
{
    private const POST_TYPES = [
        'nitip_bawakan', 'nitip_belikan', 'cari_boncengan',
        'tukang', 'perjalanan', 'keliling', 'content',
    ];

    public function chat(Request $request)
    {
        $validated = $request->validate([
            'messages' => ['required', 'array', 'min:1', 'max:30'],
            'messages.*.role' => ['required', 'in:user,assistant'],
            'messages.*.content' => ['required', 'string', 'max:2000'],
            'draft' => ['nullable', 'array'],
            'language' => ['nullable', 'in:id,en'],
        ]);

        $apiKey = config('services.openai.api_key');
        if (!$apiKey) {
            return response()->json($this->buildFallbackResponse(
                $validated['messages'],
                $validated['draft'] ?? [],
                $validated['language'] ?? 'id'
            ));
        }

        $systemPrompt = <<<'PROMPT'
Kamu adalah asisten yang membantu pengguna Numpak membuat satu postingan. Percakapan harus santai, ramah, ringkas, dan berbahasa Indonesia.
Kumpulkan informasi dengan bertanya satu per satu. Jangan mengarang informasi atau menandai draft siap jika ada data wajib yang belum disebutkan. Bila pengguna menyampaikan beberapa informasi sekaligus, simpan semuanya. Jika maksudnya belum jelas, tanyakan jenis postingan.
Jenis yang valid:
- nitip_bawakan: pengguna sudah punya barang dan mencari orang untuk membawakannya; wajib item_description, from_city, to_city, price (perkiraan harga barang, angka rupiah), fee (ongkos, angka rupiah).
- nitip_belikan: pengguna minta dibelikan barang; wajib item_description, to_city, price (perkiraan harga barang), fee (ongkos).
- cari_boncengan: mencari tumpangan; wajib from_city, to_city, travel_date.
- tukang: mencari tukang/layanan; wajib description dan location.
- perjalanan: menawarkan perjalanan dan menerima titipan/boncengan; wajib from_city, to_city, travel_date.
- keliling: jualan keliling; wajib description dan location.
- content: konten video; wajib description (caption) dan location. Jangan meminta unggahan video.
Balas HANYA JSON valid dengan bentuk {"reply":"pesan untuk pengguna","post":{"type":null,"item_description":null,"from_city":null,"to_city":null,"travel_date":null,"price":null,"fee":null,"description":null,"location":null,"armada":null},"ready":false}.
Harga harus berupa integer rupiah. Tanggal simpan sebagai ISO 8601. Jika pengguna hanya menyebut tanggal tanpa jam, tanyakan jam keberangkatan. Lokasi simpan sebagai nama/alamat teks. Armada boleh motor atau mobil jika disebutkan; selain itu null. Ketika semua data wajib sudah ada, rangkum secara singkat di reply dan set ready true. Jangan membuat postingan atau mengklaim sudah dipublikasikan.
PROMPT;

        $messages = [['role' => 'system', 'content' => $systemPrompt]];
        $draft = $validated['draft'] ?? [];
        if ($draft) {
            $messages[] = ['role' => 'system', 'content' => 'Draft sementara yang sudah terkumpul (pertahankan kecuali pengguna mengoreksi): ' . json_encode($draft, JSON_UNESCAPED_UNICODE)];
        }
        foreach ($validated['messages'] as $message) {
            $messages[] = $message;
        }

        try {
            $response = Http::withToken($apiKey)
                ->timeout(40)
                ->post('https://api.openai.com/v1/chat/completions', [
                    'model' => config('services.openai.model', 'gpt-4o-mini'),
                    'response_format' => ['type' => 'json_object'],
                    'messages' => $messages,
                    'temperature' => 0.3,
                ]);
        } catch (\Throwable $exception) {
            Log::warning('AI post assistant request failed', ['error' => $exception->getMessage()]);
            return response()->json(['message' => 'Asisten sedang sulit dihubungi. Coba lagi sebentar.'], 502);
        }

        if (!$response->successful()) {
            Log::warning('AI post assistant returned an error', ['status' => $response->status()]);
            return response()->json(['message' => 'Asisten sedang bermasalah. Coba lagi sebentar.'], 502);
        }

        $content = $response->json('choices.0.message.content');
        $result = is_string($content) ? json_decode($content, true) : null;
        if (!is_array($result) || !is_array($result['post'] ?? null) || !is_string($result['reply'] ?? null)) {
            return response()->json(['message' => 'Jawaban asisten tidak dapat diproses. Coba kirim pesan lagi.'], 502);
        }

        $post = array_intersect_key($result['post'], array_flip([
            'type', 'item_description', 'from_city', 'to_city', 'travel_date',
            'price', 'fee', 'description', 'location', 'armada',
        ]));

        if (!in_array($post['type'] ?? null, self::POST_TYPES, true)) {
            $post['type'] = null;
        }
        foreach ($post as $key => $value) {
            if (is_string($value)) {
                $post[$key] = trim($value) ?: null;
            }
        }

        $required = match ($post['type'] ?? null) {
            'nitip_bawakan' => ['item_description', 'from_city', 'to_city', 'price', 'fee'],
            'nitip_belikan' => ['item_description', 'to_city', 'price', 'fee'],
            'cari_boncengan', 'perjalanan' => ['from_city', 'to_city', 'travel_date'],
            'tukang', 'keliling', 'content' => ['description', 'location'],
            default => ['type'],
        };
        $ready = ($result['ready'] ?? false) === true
            && collect($required)->every(fn ($key) => isset($post[$key]) && $post[$key] !== '');

        foreach (['price', 'fee'] as $key) {
            if (isset($post[$key])) {
                $post[$key] = (int) preg_replace('/\D+/', '', (string) $post[$key]);
            }
        }

        return response()->json([
            'reply' => $result['reply'],
            'post' => $post,
            'ready' => $ready,
            'fallback' => false,
        ]);
    }

    /**
     * Local rule-based fallback so /create/assistant works even without OPENAI_API_KEY.
     */
    private function buildFallbackResponse(array $messages, array $existingDraft, string $language = 'id'): array
    {
        $post = array_merge([
            'type' => null,
            'item_description' => null,
            'from_city' => null,
            'to_city' => null,
            'travel_date' => null,
            'price' => null,
            'fee' => null,
            'description' => null,
            'location' => null,
            'armada' => null,
        ], array_intersect_key($existingDraft, array_flip([
            'type', 'item_description', 'from_city', 'to_city', 'travel_date',
            'price', 'fee', 'description', 'location', 'armada',
        ])));

        $lastUser = '';
        $lastAssistant = '';
        foreach ($messages as $msg) {
            if (($msg['role'] ?? '') === 'user') {
                $lastUser = trim((string) ($msg['content'] ?? ''));
            } elseif (($msg['role'] ?? '') === 'assistant') {
                $lastAssistant = strtolower(trim((string) ($msg['content'] ?? '')));
            }
        }

        $lower = strtolower($lastUser);

        // 1. Detect post type
        if (!$post['type']) {
            $post['type'] = $this->detectType($lower);
        }

        // 2. Detect armada
        if (preg_match('/\b(motor|motorbike)\b/i', $lower)) {
            $post['armada'] = 'motor';
        } elseif (preg_match('/\b(mobil|car)\b/i', $lower)) {
            $post['armada'] = 'mobil';
        } elseif (preg_match('/\b(bus)\b/i', $lower)) {
            $post['armada'] = 'bus';
        } elseif (preg_match('/\b(kereta|train)\b/i', $lower)) {
            $post['armada'] = 'kereta';
        }

        // 3. Extract from_city / to_city / location
        if (preg_match('/(?:dari|from)\s+([a-z0-9\s,.\-]+?)\s+(?:ke|to|menuju)\s+([a-z0-9\s,.\-]+?)(?=\s+(?:harga|ongkos|fee|budget|besok|hari|jam|dengan|pakai|rp|\d)|[,.!?]|$)/i', $lastUser, $m)) {
            $post['from_city'] = trim($m[1]);
            $post['to_city'] = trim($m[2]);
            $post['location'] = $post['location'] ?: $post['to_city'];
        } elseif (!$post['to_city'] && preg_match('/\b(?:ke|to|menuju)\s+([a-z0-9\s,.\-]+?)(?=\s+(?:harga|ongkos|fee|budget|besok|hari|jam|dengan|pakai|rp|\d)|[,.!?]|$)/i', $lastUser, $m)) {
            $post['to_city'] = trim($m[1]);
            $post['location'] = $post['location'] ?: $post['to_city'];
        }

        if (!$post['location'] && preg_match('/\b(?:di|at|area|lokasi)\s+([a-z0-9\s,.\-]+?)(?=\s+(?:harga|ongkos|fee|budget|besok|hari|jam|dengan|pakai|rp|\d)|[,.!?]|$)/i', $lastUser, $m)) {
            $post['location'] = trim($m[1]);
        }

        // If assistant specifically asked for a single location field
        if (!$post['from_city'] && str_contains($lastAssistant, 'dari mana') && !str_contains($lower, ' ke ')) {
            $post['from_city'] = $lastUser;
        } elseif (!$post['to_city'] && (str_contains($lastAssistant, 'tujuan') || str_contains($lastAssistant, 'ke mana')) && !str_contains($lower, 'dari ')) {
            $post['to_city'] = $lastUser;
            $post['location'] = $post['location'] ?: $post['to_city'];
        } elseif (!$post['location'] && str_contains($lastAssistant, 'lokasi')) {
            $post['location'] = $lastUser;
        }

        // 4. Extract prices / fees
        if (preg_match('/(?:ongkos|fee|jastip|upah)\s*(?:nya|sekitar|rp)?\s*([\d.,]+\s*(?:rb|ribu|k|jt|juta)?)/i', $lower, $m)) {
            $post['fee'] = $this->parseRupiah($m[1]);
        }
        if (preg_match('/(?:harga|budget|kisaran|nilai|price)\s*(?:barang|nya|sekitar|rp)?\s*([\d.,]+\s*(?:rb|ribu|k|jt|juta)?)/i', $lower, $m)) {
            $post['price'] = $this->parseRupiah($m[1]);
        }

        // Bare number fallback based on what the assistant just asked
        if (preg_match('/^\s*(?:rp\.?\s*)?([\d.,]+\s*(?:rb|ribu|k|jt|juta)?)\s*$/i', $lower, $m)) {
            $amount = $this->parseRupiah($m[1]);
            if ($amount !== null) {
                if (str_contains($lastAssistant, 'ongkos') || str_contains($lastAssistant, 'fee')) {
                    $post['fee'] = $amount;
                } elseif (str_contains($lastAssistant, 'harga') || str_contains($lastAssistant, 'budget')) {
                    $post['price'] = $amount;
                } elseif ($post['price'] === null) {
                    $post['price'] = $amount;
                } elseif ($post['fee'] === null) {
                    $post['fee'] = $amount;
                }
            }
        }

        // 5. Extract travel_date
        if (!$post['travel_date'] && (str_contains($lower, 'besok') || str_contains($lower, 'tomorrow') || str_contains($lower, 'hari ini') || str_contains($lower, 'today') || preg_match('/\b\d{4}-\d{2}-\d{2}\b/', $lower) || preg_match('/\bjam\s*\d{1,2}/i', $lower))) {
            $date = (str_contains($lower, 'besok') || str_contains($lower, 'tomorrow'))
                ? now()->addDay()
                : now();
            if (preg_match('/\b(\d{4}-\d{2}-\d{2})\b/', $lower, $dm)) {
                $date = \Carbon\Carbon::parse($dm[1]);
            }
            if (preg_match('/\b(?:jam|pukul)?\s*(\d{1,2})(?:[:.](\d{2}))?\b/i', $lower, $tm)) {
                $hour = min(23, max(0, (int) $tm[1]));
                $min = isset($tm[2]) ? min(59, max(0, (int) $tm[2])) : 0;
                $date->setTime($hour, $min, 0);
            } else {
                $date->setTime(9, 0, 0);
            }
            $post['travel_date'] = $date->toIso8601String();
        }

        // 6. Extract item_description / description
        if (in_array($post['type'], ['nitip_bawakan', 'nitip_belikan'], true) && !$post['item_description']) {
            if (str_contains($lastAssistant, 'barang') || str_contains($lastAssistant, 'apa yang')) {
                $post['item_description'] = $lastUser;
            } elseif (preg_match('/(?:bawain|bawakan|beliin|belikan|nitip|kirim)\s+([a-z0-9\s,.\-]+?)(?=\s+(?:dari|ke|di|harga|ongkos|fee|rp|\d)|[,.!?]|$)/i', $lastUser, $m)) {
                $candidate = trim($m[1]);
                if ($candidate !== '' && !in_array(strtolower($candidate), ['paket', 'barang', 'sesuatu'], true)) {
                    $post['item_description'] = $candidate;
                } elseif (strtolower($candidate) === 'paket') {
                    $post['item_description'] = 'Paket';
                }
            }
        }

        if (in_array($post['type'], ['tukang', 'keliling', 'content'], true) && !$post['description']) {
            if (str_contains($lastAssistant, 'jelaskan') || str_contains($lastAssistant, 'kebutuhan') || str_contains($lastAssistant, 'caption') || mb_strlen($lastUser) > 10) {
                $post['description'] = $lastUser;
            }
        }

        // 7. Determine missing required fields & next reply
        $required = match ($post['type']) {
            'nitip_bawakan' => ['item_description', 'from_city', 'to_city', 'price', 'fee'],
            'nitip_belikan' => ['item_description', 'to_city', 'price', 'fee'],
            'cari_boncengan', 'perjalanan' => ['from_city', 'to_city', 'travel_date'],
            'tukang', 'keliling', 'content' => ['description', 'location'],
            default => ['type'],
        };

        $missing = collect($required)->first(fn ($key) => !isset($post[$key]) || $post[$key] === '' || $post[$key] === null);

        if ($missing !== null) {
            $isEn = $language === 'en';
            $reply = match ($missing) {
                'type' => $isEn
                    ? 'What kind of post would you like to create? For example: send an item, buy an item, find a ride, on the way, find a service provider, or mobile vendor.'
                    : 'Kamu mau buat postingan apa nih? Misalnya: nitip bawain barang, nitip beliin, cari boncengan, dalam perjalanan, cari tukang, atau jualan keliling.',
                'item_description' => $post['type'] === 'nitip_belikan'
                    ? ($isEn ? 'What item would you like someone to buy?' : 'Barang apa yang mau kamu nitip beliin?')
                    : ($isEn ? 'What item would you like to send?' : 'Barangnya apa yang mau dititip bawain?'),
                'from_city' => $isEn ? 'Where is the pickup location?' : 'Dari mana lokasi asalnya?',
                'to_city' => $isEn ? 'Where is the destination?' : 'Ke mana tujuan pengantarannya?',
                'price' => $isEn ? 'What is the estimated item price? (e.g. 50000)' : 'Perkiraan harga barangnya berapa rupiah? (misal: 50000)',
                'fee' => $isEn ? 'How much delivery fee would you like to offer? (e.g. 15000)' : 'Mau kasih ongkos/fee berapa rupiah? (misal: 15000)',
                'travel_date' => $isEn ? 'When are you planning to leave? (e.g. tomorrow at 8 AM)' : 'Rencana berangkat kapan? (contoh: besok jam 8 pagi)',
                'description' => $post['type'] === 'content'
                    ? ($isEn ? 'Please write a short caption or story for your content.' : 'Tulis caption atau cerita singkat untuk kontennya ya.')
                    : ($isEn ? 'Please briefly describe your request or details.' : 'Jelaskan kebutuhan atau detail jualannya secara singkat ya.'),
                'location' => $isEn ? 'Where is the location?' : 'Di mana lokasinya?',
                default => $isEn ? 'Could you provide the remaining details?' : 'Bisa lengkapi detailnya?',
            };

            return [
                'reply' => $reply,
                'post' => $post,
                'ready' => false,
                'fallback' => true,
            ];
        }

        return [
            'reply' => $language === 'en'
                ? 'All set! Your post details are complete. Review the preview below, then tap "Create post" when ready.'
                : 'Siap! Detail postinganmu sudah lengkap. Cek pratinjau di bawah ini, lalu tekan tombol "Buat postingan" jika sudah sesuai.',
            'post' => $post,
            'ready' => true,
            'fallback' => true,
        ];
    }

    private function detectType(string $lower): ?string
    {
        return match (true) {
            str_contains($lower, 'beliin') || str_contains($lower, 'belikan') || str_contains($lower, 'titip beli') => 'nitip_belikan',
            str_contains($lower, 'bawain') || str_contains($lower, 'bawakan') || str_contains($lower, 'nitip') || str_contains($lower, 'kirim paket') || str_contains($lower, 'kirim barang') => 'nitip_bawakan',
            str_contains($lower, 'bonceng') || str_contains($lower, 'numpang') || str_contains($lower, 'nebeng') || str_contains($lower, 'tumpangan') => 'cari_boncengan',
            str_contains($lower, 'tukang') || str_contains($lower, 'servis') || str_contains($lower, 'benerin') || str_contains($lower, 'perbaiki') => 'tukang',
            str_contains($lower, 'keliling') || str_contains($lower, 'dagang') => 'keliling',
            str_contains($lower, 'perjalanan') || str_contains($lower, 'bisa bawa') || str_contains($lower, 'terima titip') => 'perjalanan',
            str_contains($lower, 'konten') || str_contains($lower, 'video') => 'content',
            default => null,
        };
    }

    private function parseRupiah(string $raw): ?int
    {
        $clean = strtolower(trim($raw));
        if ($clean === '') {
            return null;
        }
        $multiplier = 1;
        if (str_contains($clean, 'jt') || str_contains($clean, 'juta')) {
            $multiplier = 1000000;
        } elseif (str_contains($clean, 'rb') || str_contains($clean, 'ribu') || str_contains($clean, 'k')) {
            $multiplier = 1000;
        }
        $num = (float) str_replace([',', '.'], '', preg_replace('/[^0-9.,]/', '', $clean));
        if ($num <= 0) {
            return null;
        }
        return (int) round($num * $multiplier);
    }
}
