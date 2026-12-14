# Braille Studio

เว็บภาษาไทยสำหรับแปลอักษรเบรลล์ภาษาอังกฤษ 6 จุดแบบหนึ่งเซลล์ ใช้ React, Tailwind CSS, Node.js และ WebSocket เว็บแปลงข้อความและ PDF ภาษาอังกฤษในเครื่อง อ่านผลด้วยเสียงของเบราว์เซอร์ และใช้ Gemini สำหรับรูปภาพ การสรุป อธิบายคำศัพท์ และสมการซับซ้อน

**[คู่มือติดตั้งและปรับตั้งภาษาไทย](docs/setup-th.md)** ครอบคลุม Windows, macOS, iPhone Hotspot, การเชื่อม ESP32, การจูนมุมเซอร์โว และการแก้ปัญหาก่อนเดโม

## โครงสร้างโปรเจกต์

```text
.
├── b/Braille__8/
│   ├── Braille__8.ino       # เฟิร์มแวร์เดิมพร้อม WebSocket และคำสั่ง Serial
│   └── secrets.example.h   # ตัวอย่างการตั้งค่า Wi-Fi และบอร์ด
├── docs/setup-th.md        # คู่มือติดตั้งและปรับตั้งภาษาไทย
├── server/
│   ├── index.js            # HTTP, Vite และ WebSocket บนพอร์ตเดียว
│   ├── api.js              # POST /api/process และการตรวจไฟล์
│   ├── gemini.js           # Gemini REST API และ structured output
│   ├── pdf.js              # จัดการงานอ่าน PDF เบื้องหลัง
│   ├── pdf-worker.js       # PDF.js และ OCR ภาษาอังกฤษในเครื่อง
│   └── hardware.js         # การยืนยันตัวตนบอร์ด ส่งเฟรม และรอ ACK
├── shared/braille.js        # ตารางและตัวแปลง 6 จุดที่เว็บและเซิร์ฟเวอร์ใช้ร่วมกัน
├── src/                     # หน้าเครื่องแปล โหมดนักพัฒนา และ Web Speech
├── scripts/mock-esp32.js    # จำลอง ESP32 ผ่าน WebSocket
├── test/                    # ทดสอบตัวแปลง API และ WebSocket
├── .env.example
└── package.json
```

## รันเว็บเพื่อทดสอบ

ใช้ Node.js 22.13 ขึ้นไป รันคำสั่งในโฟลเดอร์โปรเจกต์

| งาน | Windows PowerShell | macOS Terminal |
| --- | --- | --- |
| ติดตั้งแพ็กเกจ | `npm.cmd ci` | `npm ci` |
| เปิดระหว่างพัฒนา | `npm.cmd run dev` | `npm run dev` |
| ทดสอบ | `npm.cmd test` | `npm test` |

เปิด [localhost:3000](http://localhost:3000) แล้วกด **ใช้ข้อความตัวอย่าง → แปลงเป็นเบรลล์ → เล่น** หรืออัปโหลด PDF ภาษาอังกฤษเพื่ออ่านข้อความในเครื่องและดูผลเบรลล์ การตั้งค่า `.env`, การบิลด์สำหรับเดโม และขั้นตอนเชื่อมบอร์ดอยู่ใน [คู่มือติดตั้งและปรับตั้ง](docs/setup-th.md)

## รูปแบบข้อมูล

`POST /api/process` รับ `multipart/form-data` (`file` ไม่บังคับ) หรือ JSON สำหรับข้อความ ซึ่งใช้ `text`, `action` (`translate`, `summarize`, `math`, `explain`), `term` และ `language` (`th-TH` หรือ `en-US`) ผล HTTP มี `job` พร้อม `logs` และ `unsupported` สำหรับ UI ส่วนปุ่ม **ดาวน์โหลด JSON** ส่งออกเฉพาะ `job` ตามรูปแบบนี้

```json
{
  "job_id": "4aa5278e-e04c-4ac4-90a2-8b47fc80f0c3",
  "raw_text": "a",
  "audio_summary": "a",
  "speed_ms": 1000,
  "braille_sequence": [
    { "char": "a", "dots": [1, 0, 0, 0, 0, 0] }
  ]
}
```

จุดเรียง `[1,2,3,4,5,6]` โดยซ้ายคือ 1–3 และขวาคือ 4–6 ตัวแปลรองรับอักษรอังกฤษแบบไม่ย่อ A–Z และ a–z ตัวพิมพ์ใหญ่มีเซลล์นำจุด `6` ตัวเลข 0–9 มีเซลล์นำ `#` จุด `3456` หนึ่งครั้งต่อกลุ่ม เครื่องหมาย `+`, `-`, `*`, `/`, `=` เป็นรหัสคณิตศาสตร์สองเซลล์ตาม UEB อุปกรณ์จะแสดงรายการตามลำดับทีละเซลล์ และเว็บจะแจ้งเตือนเมื่อพบสัญลักษณ์อื่นที่ยังไม่รองรับ [กฎ Unified English Braille](https://iceb.org/publications/ueb/)

เว็บใช้ `/ws/ui` ส่ง JSON `{ "type": "cell", "id": "...", "dots": [...] }` เซิร์ฟเวอร์ส่งต่อไปยังบอร์ดที่ `/ws/esp32` ด้วยข้อความ `DOTS <id> <6 bits>` ตารางกลางจะแสดงเซลล์ที่ส่งสำเร็จหลังได้รับ `ACK <id>` แล้วจึงนับเวลาสำหรับเซลล์ถัดไป โพรโทคอลฝั่งบอร์ดมี `HELLO ESP32 <token>`, `READY`, `ACK <id>`, `BUSY <id>` และ `CLEAR` ส่วนบอร์ดจำลองส่ง `HELLO MOCK <token>`
