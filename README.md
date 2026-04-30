# โปรเจกต์ Tauri + React + TypeScript

โปรเจกต์นี้ถูก scaffold ด้วย `create-tauri-app` และปรับ UI เป็น `React + TypeScript` พร้อม **Tailwind CSS v4** (`@tailwindcss/vite`) เหมาะสำหรับเริ่มพัฒนา Desktop App ที่ใช้ React บน Tauri และ backend ฝั่ง Rust

สไตล์ใช้ utility ของ Tailwind ใน `src/App.tsx` และนำเข้า `@import "tailwindcss"` ใน `src/styles.css`

## สิ่งที่ต้องติดตั้งก่อน (Prerequisites)

1. **Node.js** (แนะนำเวอร์ชัน LTS)
2. **Rust toolchain** (จำเป็นสำหรับรัน Tauri desktop)
   - ติดตั้งจาก [rustup.rs](https://www.rust-lang.org/tools/install)
3. **เครื่องมือที่ Tauri ต้องใช้ตาม OS**
   - ตรวจสอบจาก [Tauri Prerequisites](https://tauri.app/start/prerequisites/)

> หมายเหตุ: ในเครื่องนี้ยังไม่พบ Rust ใน `$PATH` จึงยังรัน `npm run tauri dev` ไม่ได้จนกว่าจะติดตั้ง Rust ก่อน

## วิธีใช้งานเบื้องต้น

### 1) ติดตั้ง dependencies

```bash
npm install
```

### 2) รันโหมดพัฒนา (Desktop)

```bash
npm run tauri dev
```

คำสั่งนี้จะเปิดแอป Tauri พร้อม hot reload ของฝั่ง frontend

### 3) สร้างไฟล์สำหรับ production

```bash
npm run tauri build
```

หลัง build เสร็จ จะได้ไฟล์แอปในโฟลเดอร์ `src-tauri/target/release`

## โครงสร้างสำคัญของโปรเจกต์

- `src/` โค้ด frontend (React + TypeScript)
- `src-tauri/` โค้ด Rust และ config ของ Tauri
- `src-tauri/tauri.conf.json` ตั้งค่าชื่อแอป, ไอคอน, bundle และพฤติกรรมของแอป

## คำสั่งที่ใช้บ่อย

- `npm run dev` รันเฉพาะเว็บฝั่ง Vite
- `npm run build` build frontend
- `npm run tauri dev` รัน desktop app ระหว่างพัฒนา
- `npm run tauri build` build desktop app สำหรับแจกจ่าย
