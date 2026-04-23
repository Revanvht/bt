const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const fs = require('fs');
const path = require('path');
const express = require('express');
const bodyParser = require('body-parser');

const app = express();
app.use(bodyParser.json());

// ==========================================
// 1. CONFIGURASI UTAMA
// ==========================================
const ADMIN_NUMBER = '110762995499017'; // GANTI dengan nomor WA Anda (tanpa @c.us / +)

// --- DATABASE JSON ---
const DB_PATH = './database_json';
if (!fs.existsSync(DB_PATH)) fs.mkdirSync(DB_PATH);

const files = {
    users: path.join(DB_PATH, 'users.json'),
    api_configs: path.join(DB_PATH, 'api_configs.json'),
    products: path.join(DB_PATH, 'products.json'),
    deposits: path.join(DB_PATH, 'deposits.json')
};

// Fungsi Baca/Tulis Data dengan Proteksi Error
function readData(key) {
    try {
        if (!fs.existsSync(files[key])) {
            fs.writeFileSync(files[key], JSON.stringify([]));
            return [];
        }
        const data = fs.readFileSync(files[key], 'utf8');
        return data ? JSON.parse(data) : [];
    } catch (e) {
        console.log(`Error reading ${key}:`, e.message);
        return [];
    }
}

function writeData(key, data) {
    try {
        fs.writeFileSync(files[key], JSON.stringify(data, null, 2));
    } catch (e) {
        console.log(`Error writing ${key}:`, e.message);
    }
}

// ==========================================
// 2. WHATSAPP BOT ENGINE
// ==========================================
const client = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: { 
        headless: true,
        executablePath: '/usr/bin/google-chrome-stable', 
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'] 
    }
});

client.on('qr', qr => qrcode.generate(qr, { small: true }));
client.on('ready', () => console.log('✅ Bot PPOB Siap Digunakan!'));

client.on('message', async (msg) => {
    const sender = msg.from.split('@')[0];
    const body = msg.body ? msg.body.trim() : "";
    const args = body.split('|');
    const command = args[0].toLowerCase();

    // Data Load
    let users = readData('users');
    let products = readData('products');
    let configs = readData('api_configs');
    
    const user = users.find(u => u.whatsapp_number === sender);
    const isOwner = sender === ADMIN_NUMBER;

    // --- LOG DEBUG (Opsional: Lihat di terminal jika akses ditolak) ---
    if (body.startsWith('.')) console.log(`[MSG] From: ${sender} | Cmd: ${command}`);

    // ==========================================
    // 3. PERINTAH USER (UMUM)
    // ==========================================

    if (command === '.daftar') {
        if (user) return msg.reply('❌ Anda sudah terdaftar.');
        users.push({ id: Date.now(), whatsapp_number: sender, balance: 0, role: 'user' });
        writeData('users', users);
        return msg.reply('✅ Pendaftaran Berhasil!\nKetik *.menu* untuk memulai.');
    }

    // Proteksi: Semua perintah di bawah ini wajib DAFTAR dulu
    if (['.menu', '.p', '.produk', '1', '2', '3', '4'].includes(command)) {
        if (!user) return msg.reply('⚠️ Akses Ditolak. Silakan ketik *.daftar* terlebih dahulu.');
    }

    // Menu Utama (Selection)
    if (command === '.menu') {
        let m = `*HALO USER @${sender}* 👋\n`;
        m += `💰 Saldo: Rp ${user.balance.toLocaleString()}\n\n`;
        m += `Pilih Kategori (Ketik angkanya):\n`;
        m += `1️⃣ *PULSA*\n2️⃣ *DATA/KUOTA*\n3️⃣ *GAME*\n4️⃣ *DEPOSIT*\n\n`;
        m += `Atau ketik *.produk* untuk list lengkap.`;
        return msg.reply(m);
    }

    // Logika Angka (Sub-Menu)
    if (command === '1') {
        const p = products.filter(x => x.name.toLowerCase().includes('pulsa'));
        if (p.length === 0) return msg.reply('Produk Pulsa Kosong.');
        let txt = `*LIST PULSA:*\n` + p.map(x => `- ${x.code}: ${x.name} (Rp ${x.price})`).join('\n');
        return msg.reply(txt + `\n\nCara beli: *.beli nomor|kode*`);
    }

    if (command === '.produk' || command === '.p') {
        if (products.length === 0) return msg.reply('Produk belum ada.');
        let txt = `*DAFTAR HARGA:*\n` + products.map(x => `• ${x.code} - ${x.name} (Rp ${x.price})`).join('\n');
        return msg.reply(txt);
    }

    // ==========================================
    // 4. PERINTAH ADMIN (OWNER ONLY)
    // ==========================================

    if (isOwner) {
        // Tambah Produk (.addp|SKU|Nama|Harga|Provider)
        if (command === '.addp') {
            if (args.length < 5) return msg.reply('Format: .addp|SKU|Nama|Harga|Provider');
            const [_, sku, name, price, prov] = args;
            const idx = products.findIndex(p => p.code === sku.toUpperCase());
            const data = { code: sku.toUpperCase(), name, price: parseInt(price), provider: prov.toLowerCase(), status: 'active' };
            
            if (idx > -1) products[idx] = data; else products.push(data);
            writeData('products', products);
            return msg.reply(`✅ Produk ${sku} Berhasil disimpan.`);
        }

        // Config PPOB (.setppob|Provider|URL|Key|Secret)
        if (command === '.setppob') {
            if (args.length < 5) return msg.reply('Format: .setppob|tokovoucher|URL|Key|Secret');
            const [_, prov, url, key, secret] = args;
            const idx = configs.findIndex(c => c.provider_name === prov.toLowerCase());
            const data = { provider_name: prov.toLowerCase(), base_url: url, api_key: key, api_secret: secret };
            
            if (idx > -1) configs[idx] = data; else configs.push(data);
            writeData('api_configs', configs);
            return msg.reply(`✅ Config ${prov} Berhasil diupdate.`);
        }

        // Config Payment (.setpay|URL|MerchantID|Secret)
        if (command === '.setpay') {
            if (args.length < 4) return msg.reply('Format: .setpay|URL|Key|Secret');
            const [_, url, key, secret] = args;
            const idx = configs.findIndex(c => c.provider_name === 'sakurupiah');
            const data = { provider_name: 'sakurupiah', base_url: url, api_key: key, api_secret: secret };
            
            if (idx > -1) configs[idx] = data; else configs.push(data);
            writeData('api_configs', configs);
            return msg.reply(`✅ Config Payment Berhasil diupdate.`);
        }
    } else if (body.startsWith('.')) {
        // Jika orang lain mencoba perintah titik tapi bukan admin
        const adminCmds = ['.addp', '.setppob', '.setpay'];
        if (adminCmds.includes(command)) return msg.reply('❌ Akses ditolak. Hanya Admin.');
    }
});

client.initialize();
app.listen(3000, () => console.log('Server Webhook Port 3000 Aktif'));
