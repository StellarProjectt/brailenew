#include <ESP32Servo.h>

#if __has_include("secrets.h")
#include "secrets.h"
#include <WiFi.h>
#include <WebSocketsClient.h>
void onBrailleSocket(WStype_t type, uint8_t* payload, size_t length);
#endif

// {จุด1Com, จุด2, จุด3Com, จุด4Com, จุด5, จุด6Com}
const int servoPins[6] = {17, 18, 22, 19, 23, 5};
Servo brailleServos[6];

// เก็บค่าองศาแยกทีละตัว (ปรับแก้ค่าเริ่มต้นตรงนี้ได้หลังจากจูนเสร็จแล้ว)
int angleDown[6] = {50, 0, 90, 90, 0, 0};       // องศาตอนเข็มยุบลง (0)
int angleUp[6]   = {85, 35, 0, 16, 100, 45}; // องศาตอนเข็มยกนูนขึ้น (1)

unsigned long stepDelayMs = 2000; // เวลาหน่วงต่อ 1 ตัวอักษร (ms)

// ตารางรหัสอักษรเบรลล์ A-Z {จุด1, จุด2, จุด3, จุด4, จุด5, จุด6}
const byte BRAILLE_ALPHA[26][6] = {
  {1,0,0,0,0,0}, {1,1,0,0,0,0}, {1,0,0,1,0,0}, {1,0,0,1,1,0}, {1,0,0,0,1,0}, // A-E
  {1,1,0,1,0,0}, {1,1,0,1,1,0}, {1,1,0,0,1,0}, {0,1,0,1,0,0}, {0,1,0,1,1,0}, // F-J
  {1,0,1,0,0,0}, {1,1,1,0,0,0}, {1,0,1,1,0,0}, {1,0,1,1,1,0}, {1,0,1,0,1,0}, // K-O
  {1,1,1,1,0,0}, {1,1,1,1,1,0}, {1,1,1,0,1,0}, {0,1,1,1,0,0}, {0,1,1,1,1,0}, // P-T
  {1,0,1,0,0,1}, {1,1,1,0,0,1}, {0,1,0,1,1,1}, {1,0,1,1,0,1}, {1,0,1,1,1,1}, // U-Y
  {1,0,1,0,1,1}                                                              // Z
};

const byte SIGN_CAP[6]   = {0,0,0,0,0,1};
const byte SIGN_NUM[6]   = {0,0,1,1,1,1};
const byte SIGN_SPACE[6] = {0,0,0,0,0,0};

void setDots(const byte dots[6], String label) {
  Serial.print("แสดงผล: ");
  Serial.print(label);
  Serial.print("  -> จุด [");
  for (int i = 0; i < 6; i++) {
    brailleServos[i].write(dots[i] == 1 ? angleUp[i] : angleDown[i]);
    Serial.print(dots[i]);
    if (i < 5) Serial.print(" ");
  }
  Serial.println("]");
}

#if __has_include("secrets.h")
WebSocketsClient brailleSocket;
bool networkReady = false;
bool networkDotsActive = false;
bool serialBusy = false;

void clearNetworkDots() {
  if (networkDotsActive) setDots(SIGN_SPACE, "[WS CLEAR]");
  networkDotsActive = false;
}

void onBrailleSocket(WStype_t type, uint8_t* payload, size_t length) {
  if (type == WStype_CONNECTED) {
    brailleSocket.sendTXT("HELLO ESP32 " BRAILLE_WS_TOKEN);
  } else if (type == WStype_DISCONNECTED) {
    networkReady = false;
    clearNetworkDots();
  } else if (type == WStype_TEXT && length <= 44) {
    char message[45] = {};
    memcpy(message, payload, length);
    if (strcmp(message, "READY") == 0) {
      networkReady = true;
      Serial.println("[WS_READY]");
      return;
    }
    if (!networkReady) return;
    if (strcmp(message, "CLEAR") == 0) {
      clearNetworkDots();
      return;
    }
    if (strncmp(message, "DOTS ", 5) != 0) return;
    char* id = message + 5;
    char* separator = strchr(id, ' ');
    if (!separator || separator == id || separator - id > 32) return;
    *separator = '\0';
    const char* bits = separator + 1;
    if (strlen(bits) != 6 || strspn(bits, "01") != 6) return;
    char reply[40];
    if (serialBusy) {
      snprintf(reply, sizeof(reply), "BUSY %s", id);
    } else {
      byte dots[6];
      for (int i = 0; i < 6; i++) dots[i] = bits[i] - '0';
      setDots(dots, "[WS]");
      networkDotsActive = true;
      snprintf(reply, sizeof(reply), "ACK %s", id);
    }
    brailleSocket.sendTXT(reply);
  }
}
#endif

void serviceNetwork() {
#if __has_include("secrets.h")
  if (WiFi.status() == WL_CONNECTED) {
    brailleSocket.loop();
  } else if (networkReady) {
    brailleSocket.disconnect();
  }
#endif
}

void servoDelay(unsigned long duration) {
  unsigned long started = millis();
  while (millis() - started < duration) {
    serviceNetwork();
    delay(5);
  }
}

void printConfig() {
  Serial.println("\n--- ค่าองศาปัจจุบัน (นำไปอัปเดตในโค้ดได้) ---");
  Serial.print("int angleDown[6] = {");
  for (int i = 0; i < 6; i++) {
    Serial.print(angleDown[i]);
    if (i < 5) Serial.print(", ");
  }
  Serial.println("};");

  Serial.print("int angleUp[6]   = {");
  for (int i = 0; i < 6; i++) {
    Serial.print(angleUp[i]);
    if (i < 5) Serial.print(", ");
  }
  Serial.println("};");
  Serial.println("-------------------------------------------\n");
}

void printHelp() {
  Serial.println("\n================ คู่มือคำสั่ง Serial Monitor ================");
  Serial.println("1. โหมดจูนองศา Servo:");
  Serial.println("   - ยกเข็มทั้งหมดขึ้น    : พิมพ์  /up");
  Serial.println("   - ลดเข็มทั้งหมดลง     : พิมพ์  /down");
  Serial.println("   - ตั้งองศาขึ้นรายตัว   : พิมพ์  /u <จุด 1-6> <องศา>  เช่น  /u 1 65");
  Serial.println("   - ตั้งองศาลงรายตัว   : พิมพ์  /d <จุด 1-6> <องศา>  เช่น  /d 1 10");
  Serial.println("   - ทดสอบขยับทีละจุด   : พิมพ์  /test");
  Serial.println("   - ดูค่าองศาทั้งหมด    : พิมพ์  /info");
  Serial.println("   - ตั้งความเร็ว (ms)   : พิมพ์  /speed 800");
  Serial.println("2. โหมดทดสอบแปลข้อความ:");
  Serial.println("   - พิมพ์ข้อความภาษาอังกฤษหรือตัวเลขแล้วกด Enter เช่น  Hello 123");
  Serial.println("===========================================================\n");
}

void playText(String text) {
  bool inNum = false;
  for (int i = 0; i < text.length(); i++) {
    char c = text[i];
    if (c >= 'A' && c <= 'Z') {
      inNum = false;
      setDots(SIGN_CAP, "[CAP]");
      servoDelay(stepDelayMs);
      setDots(BRAILLE_ALPHA[c - 'A'], String(c));
      servoDelay(stepDelayMs);
    } else if (c >= 'a' && c <= 'z') {
      inNum = false;
      setDots(BRAILLE_ALPHA[c - 'a'], String(c));
      servoDelay(stepDelayMs);
    } else if (c >= '0' && c <= '9') {
      if (!inNum) {
        setDots(SIGN_NUM, "[NUM]");
        servoDelay(stepDelayMs);
        inNum = true;
      }
      int idx = (c == '0') ? 9 : (c - '1');
      setDots(BRAILLE_ALPHA[idx], String(c));
      servoDelay(stepDelayMs);
    } else if (c == ' ') {
      inNum = false;
      setDots(SIGN_SPACE, "[SPACE]");
      servoDelay(stepDelayMs);
    }
  }
  setDots(SIGN_SPACE, "[จบข้อความ]");
}

void setup() {
  Serial.begin(115200);
  delay(1000);

  for (int i = 0; i < 6; i++) {
    brailleServos[i].setPeriodHertz(50);
    brailleServos[i].attach(servoPins[i], 500, 2400);
    brailleServos[i].write(angleDown[i]);
  }

  printHelp();

#if __has_include("secrets.h")
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(BRAILLE_WIFI_SSID, BRAILLE_WIFI_PASSWORD);
  brailleSocket.begin(BRAILLE_WS_HOST, BRAILLE_WS_PORT, "/ws/esp32");
  brailleSocket.onEvent(onBrailleSocket);
  brailleSocket.setReconnectInterval(3000);
  brailleSocket.enableHeartbeat(10000, 2000, 2);
#endif
}

void loop() {
  serviceNetwork();
  if (Serial.available() > 0) {
    String cmd = Serial.readStringUntil('\n');
    cmd.trim();
    if (cmd.length() == 0) return;

#if __has_include("secrets.h")
    serialBusy = true;
    if (!cmd.equalsIgnoreCase("/info") && !cmd.equalsIgnoreCase("/help") &&
        !cmd.startsWith("/speed ")) networkDotsActive = false;
#endif

    // --- กลุ่มคำสั่งจูนองศา (ขึ้นต้นด้วย /) ---
    if (cmd.equalsIgnoreCase("/up")) {
      for (int i = 0; i < 6; i++) brailleServos[i].write(angleUp[i]);
      Serial.println("-> ยกเข็มทั้ง 6 จุดขึ้น (UP)");
    }
    else if (cmd.equalsIgnoreCase("/down")) {
      for (int i = 0; i < 6; i++) brailleServos[i].write(angleDown[i]);
      Serial.println("-> ลดเข็มทั้ง 6 จุดลง (DOWN)");
    }
    else if (cmd.equalsIgnoreCase("/test")) {
      Serial.println("-> ทดสอบขยับไล่ตั้งแต่จุดที่ 1 ถึง 6...");
      for (int i = 0; i < 6; i++) {
        Serial.printf("   จุดที่ %d (GPIO %d)\n", i + 1, servoPins[i]);
        brailleServos[i].write(angleUp[i]);
        servoDelay(400);
        brailleServos[i].write(angleDown[i]);
        servoDelay(200);
      }
    }
    else if (cmd.equalsIgnoreCase("/info")) {
      printConfig();
    }
    else if (cmd.startsWith("/u ") || cmd.startsWith("/U ")) {
      int pinIdx = cmd.substring(3, 4).toInt() - 1;
      int deg = cmd.substring(5).toInt();
      if (pinIdx >= 0 && pinIdx < 6 && deg >= 0 && deg <= 180) {
        angleUp[pinIdx] = deg;
        brailleServos[pinIdx].write(deg);
        Serial.printf("-> ตั้งค่าจุดที่ %d (UP) = %d องศา\n", pinIdx + 1, deg);
      }
    }
    else if (cmd.startsWith("/d ") || cmd.startsWith("/D ")) {
      int pinIdx = cmd.substring(3, 4).toInt() - 1;
      int deg = cmd.substring(5).toInt();
      if (pinIdx >= 0 && pinIdx < 6 && deg >= 0 && deg <= 180) {
        angleDown[pinIdx] = deg;
        brailleServos[pinIdx].write(deg);
        Serial.printf("-> ตั้งค่าจุดที่ %d (DOWN) = %d องศา\n", pinIdx + 1, deg);
      }
    }
    else if (cmd.startsWith("/speed ")) {
      stepDelayMs = cmd.substring(7).toInt();
      Serial.printf("-> ตั้งความเร็ว = %lu ms/ตัวอักษร\n", stepDelayMs);
    }
    else if (cmd.equalsIgnoreCase("/help")) {
      printHelp();
    }
    // --- โหมดแปลข้อความเป็นอักษรเบรลล์ ---
    else {
      Serial.println("\nเริ่มแปลข้อความ: " + cmd);
      playText(cmd);
    }
#if __has_include("secrets.h")
    serialBusy = false;
#endif
  }
}
