const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const fs = require('fs');
const path = require('path');
const express = require('express');
const bodyParser = require('body-parser');

const app = express();
app.use(bodyParser.json());

// ==========================================
// CONFIGURASI ADMIN (WAJIB DIISI)
// ==========================================
const ADMIN_NUMBER = '628xxxxxxxxxx'; // Ganti dengan nomor WA Anda (Format: 628xxx tanpa @c.us)

// --- DATABASE JSON ---
const DB_PATH = './database_json';
if (!fs.existsSync(DB_PATH)) fs.mkdirSync(DB_PATH);

const files = {
    users: path.join(DB_PATH, 'users.json'),
    api_configs: path.join(DB_PATH, 'api_configs.json'),
    products: path.join(DB_PATH, 'products.json'),
    deposits: path.join(DB_PATH, 'deposits.json')
};

function readData(key) {
    if (!fs.existsSync(files[key])) return [];
    return JSON.parse(fs.readFileSync(files[key]));
}

function writeData(key, data) {
    fs.writeFileSync(files[key], JSON.stringify(data, null, 2));
}

// --- WHATSAPP BOT ---
const client = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: { 
        headless: true,
        executablePath: '/usr/bin/google-chrome-stable', 
        args: ['--no-sandbox', '--disable-setuid-sandbox'] 
    }
});

client.on('qr', qr => qrcode.generate(qr, { small: true }));
client.on('ready', () => console.log('Bot PPOB Terhubung!'));

client.on('message', async (msg) => {
    const sender = msg.from.split('@')[0];
    const body = msg.body;
    const args = body.split('|');
    const command = args[0].trim().toLowerCase();

    // Fungsi Cek Admin
    const isOwner = sender === ADMIN_NUMBER;

    let users = readData('users');
    let products = readData('products');
    let configs = readData('api_configs');
    const user = users.find(u => u.whatsapp_number === sender);

    // ==========================================
    // MENU USER UMUM
    // ==========================================
    if (command === '.daftar') {
        if (user) return msg.reply('Anda sudah terdaftar.');
        users.push({ id: Date.now(), whatsapp_number: sender, balance: 0 });
        writeData('users', users);
        return msg.reply('Pendaftaran berhasil! Ketik .menu');
    }

    if (command === '.menu') {
        if (!user) return msg.reply('Silakan daftar dulu via .daftar');
        let txt = `*MENU PPOB*\nSaldo: Rp ${user.balance.toLocaleString()}\n\n`;
        txt += `1. .produk (Lihat List)\n2. .deposit [jumlah]\n3. .beli [nomor]|[kode]`;
        if (isOwner) txt += `\n\n*ADMIN MENU:*\n- .addp (Tambah Produk)\n- .setppob (Config PPOB)\n- .setpay (Config Payment)`;
        return msg.reply(txt);
    }

    // ==========================================
    // MENU KHUSUS ADMIN (ONLY ADMIN)
    // ==========================================

    // 1. Tambah/Edit Produk via WA
    // Format: .addp|SKU|Nama|Harga|Provider
    if (command === '.addp') {
        if (!isOwner) return msg.reply('❌ Akses Ditolak.');
        if (args.length < 5) return msg.reply('Format: .addp|SKU|Nama|Harga|Provider');
        
        const [_, sku, name, price, provider] = args;
        const index = products.findIndex(p => p.code === sku.toUpperCase());
        const dataProd = { code: sku.toUpperCase(), name, price: parseInt(price), provider, status: 'active' };

        if (index > -1) products[index] = dataProd;
        else products.push(dataProd);

        writeData('products', products);
        return msg.reply(`✅ Produk ${name} (${sku}) berhasil disimpan.`);
    }

    // 2. Setting API PPOB (Tokovoucher/Digiflazz)
    // Format: .setppob|Provider|URL|Key|Secret
    if (command === '.setppob') {
        if (!isOwner) return msg.reply('❌ Akses Ditolak.');
        if (args.length < 5) return msg.reply('Format: .setppob|tokovoucher|URL|Key|Secret');

        const [_, prov, url, key, secret] = args;
        const index = configs.findIndex(c => c.provider_name === prov.toLowerCase());
        const dataCfg = { provider_name: prov.toLowerCase(), base_url: url, api_key: key, api_secret: secret };

        if (index > -1) configs[index] = dataCfg;
        else configs.push(dataCfg);

        writeData('api_configs', configs);
        return msg.reply(`✅ Konfigurasi ${prov} berhasil diperbarui.`);
    }

    // 3. Setting Payment Gateway (SakuRupiah)
    // Format: .setpay|URL|MerchantID|SecretToken
    if (command === '.setpay') {
        if (!isOwner) return msg.reply('❌ Akses Ditolak.');
        if (args.length < 4) return msg.reply('Format: .setpay|URL|MerchantID|SecretToken');

        const [_, url, key, secret] = args;
        const index = configs.findIndex(c => c.provider_name === 'sakurupiah');
        const dataCfg = { provider_name: 'sakurupiah', base_url: url, api_key: key, api_secret: secret };

        if (index > -1) configs[index] = dataCfg;
        else configs.push(dataCfg);

        writeData('api_configs', configs);
        return msg.reply(`✅ Konfigurasi SakuRupiah berhasil diperbarui.`);
    }
});

client.initialize();
app.listen(3000, () => console.log('API Webhook berjalan di port 3000'));
