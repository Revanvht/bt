const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const crypto = require('crypto');
const express = require('express');
const bodyParser = require('body-parser');

const app = express();
app.use(bodyParser.json());

// ==========================================
// 1. KONFIGURASI ADMIN & DATABASE
// ==========================================
const ADMIN_NUMBER = '628xxx'; // GANTI dengan nomor WhatsApp Anda

const DB_PATH = './database_json';
if (!fs.existsSync(DB_PATH)) fs.mkdirSync(DB_PATH);

const files = {
    users: path.join(DB_PATH, 'users.json'),
    api_configs: path.join(DB_PATH, 'api_configs.json'),
    products: path.join(DB_PATH, 'products.json'),
    transactions: path.join(DB_PATH, 'transactions.json')
};

function readData(key) {
    try {
        if (!fs.existsSync(files[key])) {
            fs.writeFileSync(files[key], JSON.stringify([]));
            return [];
        }
        const data = fs.readFileSync(files[key], 'utf8');
        return data ? JSON.parse(data) : [];
    } catch (e) {
        return [];
    }
}

function writeData(key, data) {
    fs.writeFileSync(files[key], JSON.stringify(data, null, 2));
}

// ==========================================
// 2. INISIALISASI BOT
// ==========================================
const client = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: { 
        headless: true,
        executablePath: '/usr/bin/google-chrome-stable', 
        args: ['--no-sandbox', '--disable-setuid-sandbox'] 
    }
});

client.on('qr', qr => qrcode.generate(qr, { small: true }));
client.on('ready', () => console.log('✅ Bot PPOB Online!'));

// ==========================================
// 3. LOGIKA PESAN MASUK
// ==========================================
client.on('message', async (msg) => {
    const sender = msg.from.split('@')[0];
    const body = msg.body ? msg.body.trim() : "";
    const args = body.split('|');
    const command = args[0].toLowerCase();

    let users = readData('users');
    let products = readData('products');
    let configs = readData('api_configs');
    let trxs = readData('transactions');
    
    const user = users.find(u => u.whatsapp_number === sender);
    const isOwner = sender === ADMIN_NUMBER;

    // --- FITUR DAFTAR ---
    if (command === '.daftar') {
        if (user) return msg.reply('❌ Anda sudah terdaftar.');
        users.push({ id: Date.now(), whatsapp_number: sender, balance: 0 });
        writeData('users', users);
        return msg.reply('✅ Berhasil daftar! Ketik *.menu*');
    }

    // Proteksi User
    if (!user && !isOwner && command.startsWith('.')) {
        return msg.reply('⚠️ Silakan ketik *.daftar* terlebih dahulu.');
    }

    // --- MENU UTAMA & SELECTION ---
    if (command === '.menu' || command === '.p') {
        let m = `*MENU UTAMA PPOB* 👋\nSaldo: Rp ${user.balance.toLocaleString()}\n\n`;
        m += `1️⃣ *PULSA*\n2️⃣ *DATA*\n3️⃣ *TOPUP GAME*\n4️⃣ *CEK SALDO & DEPOSIT*\n\n`;
        m += `Ketik angka pilihan atau *.produk* untuk list lengkap.`;
        return msg.reply(m);
    }

    if (command === '1') {
        const p = products.filter(x => x.name.toLowerCase().includes('pulsa'));
        let txt = `*LIST PULSA:*\n` + p.map(x => `- ${x.code}: ${x.name} (Rp ${x.price})`).join('\n');
        return msg.reply(txt + `\n\nCara beli: *.beli nomor|kode*`);
    }

    if (command === '.produk') {
        if (products.length === 0) return msg.reply('Belum ada produk.');
        let txt = `*DAFTAR HARGA:*\n` + products.map(x => `• ${x.code} - ${x.name} (Rp ${x.price})`).join('\n');
        return msg.reply(txt);
    }

    // --- LOGIKA PEMBELIAN (PPOB) ---
    if (command === '.beli') {
        if (args.length < 3) return msg.reply('❌ Format: .beli nomor|kode');
        const target = args[1].trim();
        const code = args[2].trim().toUpperCase();

        const prod = products.find(p => p.code === code);
        if (!prod) return msg.reply('❌ Kode produk salah.');

        // CEK SALDO
        if (user.balance < prod.price) {
            return msg.reply(`❌ *SALDO TIDAK CUKUP!*\nHarga: Rp ${prod.price.toLocaleString()}\nSaldo Anda: Rp ${user.balance.toLocaleString()}`);
        }

        const api = configs.find(c => c.provider_name === prod.provider.toLowerCase());
        if (!api) return msg.reply('❌ API Provider belum diset Admin.');

        msg.reply(`⏳ Memproses *${prod.name}* ke *${target}*...`);

        try {
            const refId = 'TRX' + Date.now();
            
            // --- EKSEKUSI API (CONTOH) ---
            // const res = await axios.post(api.base_url, { ... });
            // const status = res.data.status; // sukses, pending, atau gagal
            
            const status = 'sukses'; // Simulasi respon
            const sn = 'SN-' + Math.floor(Math.random() * 100000000);

            if (status === 'sukses') {
                const uIdx = users.findIndex(u => u.whatsapp_number === sender);
                users[uIdx].balance -= prod.price;
                writeData('users', users);

                trxs.push({ id: refId, user: sender, target, prod: prod.name, status: 'SUKSES', sn });
                writeData('transactions', trxs);

                return msg.reply(`✅ *TRANSAKSI BERHASIL*\n\nID: ${refId}\nItem: ${prod.name}\nTujuan: ${target}\nSN: ${sn}\nSisa Saldo: Rp ${users[uIdx].balance.toLocaleString()}`);

            } else if (status === 'pending') {
                const uIdx = users.findIndex(u => u.whatsapp_number === sender);
                users[uIdx].balance -= prod.price;
                writeData('users', users);

                return msg.reply(`⏳ *TRANSAKSI PENDING*\nSaldo terpotong, pesanan sedang diproses. Cek SN secara berkala.\nID: ${refId}`);

            } else {
                return msg.reply(`❌ *TRANSAKSI GAGAL*\nSaldo tidak terpotong. Silakan coba beberapa saat lagi.`);
            }
        } catch (err) {
            return msg.reply('❌ Terjadi kesalahan koneksi ke Provider.');
        }
    }

    // --- FITUR ADMIN ---
    if (isOwner) {
        if (command === '.addp') {
            const [_, sku, name, price, prov] = args;
            const idx = products.findIndex(p => p.code === sku.toUpperCase());
            const data = { code: sku.toUpperCase(), name, price: parseInt(price), provider: prov.toLowerCase() };
            if (idx > -1) products[idx] = data; else products.push(data);
            writeData('products', products);
            return msg.reply(`✅ Produk ${sku} disimpan.`);
        }

        if (command === '.setppob') {
            const [_, prov, url, key, secret] = args;
            const idx = configs.findIndex(c => c.provider_name === prov.toLowerCase());
            const data = { provider_name: prov.toLowerCase(), base_url: url, api_key: key, api_secret: secret };
            if (idx > -1) configs[idx] = data; else configs.push(data);
            writeData('api_configs', configs);
            return msg.reply(`✅ API ${prov} aktif.`);
        }
        
        if (command === '.tambahsaldo') {
            const [_, targetWa, jumlah] = args;
            const uIdx = users.findIndex(u => u.whatsapp_number === targetWa);
            if (uIdx === -1) return msg.reply('User tidak ditemukan.');
            users[uIdx].balance += parseInt(jumlah);
            writeData('users', users);
            return msg.reply(`✅ Saldo ${targetWa} bertambah Rp ${jumlah}.`);
        }
    }
});

client.initialize();
app.listen(3000, () => console.log('API Port 3000 Active'));
