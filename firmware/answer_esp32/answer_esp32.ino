/*
  answer - ESP32 sensor node
  Serves JSON at http://<esp32-ip>/data on your Wi-Fi network.

  Profile 1 (smart farming):         {"soil": 48.2, "temp": 29.5}
  Profile 0 (predictive maintenance): {"vib": 1.23, "temp": 58.4}

  Libraries (Arduino Library Manager):
    - OneWire
    - DallasTemperature
    - Adafruit MPU6050 (installs Adafruit Unified Sensor + BusIO)
  Board: "ESP32 Dev Module"   (not tested on hardware: calibrate before trusting readings)

  Wiring:
    Capacitive soil sensor  -> GPIO34 (analog), 3.3V, GND
    DS18B20 data            -> GPIO4 (+ 4.7k pull-up to 3.3V), 3.3V, GND
    MPU6050 (I2C)           -> SDA GPIO21, SCL GPIO22, 3.3V, GND
*/
#include <WiFi.h>
#include <WebServer.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <Wire.h>
#include <Adafruit_MPU6050.h>
#include <Adafruit_Sensor.h>

const char* WIFI_SSID = "YOUR_WIFI_NAME";
const char* WIFI_PASS = "YOUR_WIFI_PASSWORD";

#define PROFILE_FARM 1          // 1 = smart farming, 0 = predictive maintenance

#define SOIL_PIN 34
#define ONEWIRE_PIN 4
const int SOIL_DRY = 3200;      // ADC reading with the sensor in dry air  (calibrate!)
const int SOIL_WET = 1400;      // ADC reading with the sensor in water    (calibrate!)

WebServer server(80);
OneWire oneWire(ONEWIRE_PIN);
DallasTemperature ds(&oneWire);
Adafruit_MPU6050 mpu;

float readSoilPercent() {
  long sum = 0;
  for (int i = 0; i < 16; i++) { sum += analogRead(SOIL_PIN); delay(2); }
  float raw = sum / 16.0;
  float pct = (SOIL_DRY - raw) * 100.0 / (SOIL_DRY - SOIL_WET);
  return constrain(pct, 0, 100);
}

// Returns NAN when the sensor is not connected (DS18B20 reports -127)
float readTemp() {
  ds.requestTemperatures();
  float t = ds.getTempCByIndex(0);
  return (t < -100) ? NAN : t;
}

// RMS of the variation of acceleration magnitude (m/s^2) over ~0.5 s.
// A rough health indicator: record the value on a healthy machine and
// set the alarm limit in the app to about 2x that baseline.
float readVibRms() {
  const int N = 200;
  static float buf[N];
  double mean = 0;
  sensors_event_t a, g, tmp;
  for (int i = 0; i < N; i++) {
    mpu.getEvent(&a, &g, &tmp);
    buf[i] = sqrt(a.acceleration.x * a.acceleration.x +
                  a.acceleration.y * a.acceleration.y +
                  a.acceleration.z * a.acceleration.z);
    mean += buf[i];
    delay(2);
  }
  mean /= N;
  double s = 0;
  for (int i = 0; i < N; i++) { double d = buf[i] - mean; s += d * d; }
  return sqrt(s / N);
}

String num(float v, int dec) { return isnan(v) ? String("null") : String(v, dec); }

void handleData() {
  server.sendHeader("Access-Control-Allow-Origin", "*");   // lets the app read it
  String j = "{";
#if PROFILE_FARM
  j += "\"soil\":" + num(readSoilPercent(), 1) + ",\"temp\":" + num(readTemp(), 1);
#else
  j += "\"vib\":" + num(readVibRms(), 3) + ",\"temp\":" + num(readTemp(), 1);
#endif
  j += "}";
  server.send(200, "application/json", j);
}

void setup() {
  Serial.begin(115200);
  analogReadResolution(12);
  ds.begin();
#if !PROFILE_FARM
  Wire.begin();
  if (!mpu.begin()) { Serial.println("MPU6050 not found"); while (true) delay(1000); }
  mpu.setAccelerometerRange(MPU6050_RANGE_8_G);
  mpu.setFilterBandwidth(MPU6050_BAND_44_HZ);
#endif
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  while (WiFi.status() != WL_CONNECTED) { delay(500); Serial.print("."); }
  Serial.println();
  Serial.print("Open the app > Monitor > Live and enter: http://");
  Serial.println(WiFi.localIP());
  server.on("/data", handleData);
  server.begin();
}

void loop() { server.handleClient(); }
