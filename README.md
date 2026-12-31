# Katalog Multi Akun untuk Windows x64

Unduh Katalog-Windows-x64.zip dari Releases dan ekstrak ke folder yang bisa ditulis. Pasang Python 3.13 atau lebih baru dengan perintah python tersedia di PATH. Jalankan **Katalog Multi Akun.cmd**. Gunakan **Katalog Grafis Kompatibel.cmd** jika tampilan bermasalah.

## Pembaruan

Sejak v1.0.1, pembaruan diunduh langsung dari GitHub tanpa login. Pengguna v1.0.0 tanpa GitHub CLI perlu mengekstrak ZIP terbaru sekali ke folder baru. Klik status versi di kiri untuk memeriksa kembali.

Saat aplikasi dibuka dan setiap enam jam, aplikasi memeriksa rilis stabil terbaru dan mengunduh ZIP jika versinya lebih tinggi. Setelah SHA-256 cocok dengan metadata GitHub, versi baru disiapkan di updates. Simpan pekerjaan, tutup semua jendela, lalu gunakan peluncur CMD yang sama. Untuk kembali ke versi bawaan saat ada masalah, tutup aplikasi dan pindahkan folder updates keluar dari folder aplikasi sebelum membuka kembali.

Profil dan sesi tersimpan di %LOCALAPPDATA%\KatalogNego. Rilis hanya menyertakan aplikasi. Nama, email, catatan, pengaturan profil, sesi dan kata sandi lokal tidak dikirim ke GitHub. Pastikan akun di portal sesuai sebelum bertransaksi. Backup profil JSON tidak mencakup sesi atau kata sandi.

## Membuat rilis

Gunakan Node.js dan npm ci di folder browser. Pastikan runtime Electron Windows x64 tersedia di browser/node_modules/electron/dist. Sesuaikan versi package.json dan package-lock.json, lalu jalankan python build_release.py dari folder utama. Publikasikan ZIP dengan tag vMAJOR.MINOR.PATCH sesuai versi paket sebagai rilis stabil terbaru.
