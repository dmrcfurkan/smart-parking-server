require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { Pool } = require("pg");

const app = express();
const PORT = 3000;
const pool = new Pool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD
});
pool
  .connect()
  .then((client) => {
    console.log("PostgreSQL baglantisi basarili!");
    client.release();
  })
  .catch((err) => {
    console.error("PostgreSQL baglanti hatasi:", err.message);
  });

app.use(cors());
app.use(express.json());

let parkingData = {
  park_yeri_1: "bos",
  park_yeri_2: "bos",
  sensor_1_mesafe: 0,
  sensor_2_mesafe: 0,
  doluluk_orani: 0,
  bariyer_durumu: "kapali",
};

// Ana sayfa testi
app.get("/", (req, res) => {
  res.send("Smart Parking Server is running!");
});

app.get("/api/parking/history", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM parking_readings ORDER BY id DESC LIMIT 20"
    );

    res.json(result.rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Veriler alinamadi" });
  }
});

// ESP8266'dan veri alma

app.post("/api/parking", async (req, res) => {
  try {
    const {
      park_yeri_1,
      park_yeri_2,
      sensor_1_mesafe,
      sensor_2_mesafe,
      doluluk_orani,
      bariyer_durumu,
    } = req.body;

    if (
      !["bos", "dolu"].includes(park_yeri_1) ||
      !["bos", "dolu"].includes(park_yeri_2) ||
      typeof sensor_1_mesafe !== "number" ||
      typeof sensor_2_mesafe !== "number" ||
      typeof doluluk_orani !== "number" ||
      !["acik", "kapali"].includes(bariyer_durumu)
    ) {
      return res.status(400).json({
        success: false,
        message: "Gecersiz veri formati",
      });
    }

    pool
      .query("SELECT * FROM parking_readings ORDER BY id DESC LIMIT 5")
      .then((result) => {
        console.log("Tablo verileri:", result.rows);
      })
      .catch((err) => {
        console.error("Tablo sorgu hatasi:", err.message);
      });

    await pool.query(
      `INSERT INTO parking_readings
      (park_yeri_1, park_yeri_2, sensor_1_mesafe,
       sensor_2_mesafe, doluluk_orani, bariyer_durumu)
      VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        park_yeri_1,
        park_yeri_2,
        sensor_1_mesafe,
        sensor_2_mesafe,
        doluluk_orani,
        bariyer_durumu,
      ],
    );

    parkingData = {
      park_yeri_1,
      park_yeri_2,
      sensor_1_mesafe,
      sensor_2_mesafe,
      doluluk_orani,
      bariyer_durumu,
      updatedAt: new Date(),
    };

    console.log("Veri PostgreSQL'e kaydedildi:", parkingData);

    res.json({
      success: true,
      message: "Veri basariyla kaydedildi",
    });
  } catch (error) {
    console.error("Veritabani kayit hatasi:", error.message);

    res.status(500).json({
      success: false,
      message: "Veri kaydedilemedi",
    });
  }
});

// Otopark verisini okuma
app.get("/api/parking", (req, res) => {
  res.json(parkingData);
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on port ${PORT}`);
});
