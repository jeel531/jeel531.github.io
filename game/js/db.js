(function () {
  'use strict';

  const DB_NAME = 'JeelVaghaniOfflineDB';
  const DB_VERSION = 1;
  const LS_KEY = 'jeel_vaghani_offline_save_v1';
  const LOG_LS_KEY = 'jeel_vaghani_offline_logs_v1';

  const VEHICLES = [
    {
      id: 'vice_turbo',
      nameEn: 'Vice Turbo',
      nameGu: 'વાઇસ ટર્બો',
      color: 0xe11d48,
      accent: 0xfacc15,
      neon: 0x00f0ff,
      maxSpeed: 54,
      accel: 42,
      turnSpeed: 2.8,
      mass: 1.2,
      w: 2.3,
      h: 1.35,
      l: 4.8,
      style: 'coupe'
    },
    {
      id: 'miami_gold',
      nameEn: 'Miami Gold GT',
      nameGu: 'મિયામી ગોલ્ડ GT',
      color: 0xf59e0b,
      accent: 0x111827,
      neon: 0xff2e93,
      maxSpeed: 60,
      accel: 46,
      turnSpeed: 2.7,
      mass: 1.35,
      w: 2.35,
      h: 1.3,
      l: 4.9,
      style: 'super'
    },
    {
      id: 'cyber_ghost',
      nameEn: 'Cyber Ghost',
      nameGu: 'સાયબર ઘોસ્ટ',
      color: 0x06b6d4,
      accent: 0xf8fafc,
      neon: 0x38bdf8,
      maxSpeed: 64,
      accel: 50,
      turnSpeed: 3.0,
      mass: 1.15,
      w: 2.25,
      h: 1.22,
      l: 4.7,
      style: 'hyper'
    },
    {
      id: 'titan_4x4',
      nameEn: 'Titan 4x4 Crasher',
      nameGu: 'ટાઇટન 4x4 ક્રેશર',
      color: 0x10b981,
      accent: 0xfbbf24,
      neon: 0x22c55e,
      maxSpeed: 48,
      accel: 38,
      turnSpeed: 2.4,
      mass: 2.5,
      w: 2.7,
      h: 1.9,
      l: 5.3,
      style: 'suv'
    },
    {
      id: 'police_cruiser',
      nameEn: 'JV Police Interceptor',
      nameGu: 'પોલીસ ઇન્ટરસેપ્ટર',
      color: 0xf8fafc,
      accent: 0x0f172a,
      neon: 0x3b82f6,
      maxSpeed: 58,
      accel: 45,
      turnSpeed: 2.85,
      mass: 1.5,
      w: 2.35,
      h: 1.45,
      l: 4.9,
      style: 'police'
    }
  ];

  const WEAPONS = [
    {
      id: 'pistol',
      nameEn: 'Eagle Pistol',
      nameGu: 'ઈગલ પિસ્તોલ',
      short: 'PISTOL',
      fireRate: 0.28,
      speed: 105,
      damage: 55,
      pellets: 1,
      spread: 0.02,
      range: 75,
      color: 0xffe066,
      sound: 'pistol'
    },
    {
      id: 'smg',
      nameEn: 'MP5 Rapid SMG',
      nameGu: 'MP5 રેપિડ SMG',
      short: 'MP5 SMG',
      fireRate: 0.11,
      speed: 115,
      damage: 34,
      pellets: 1,
      spread: 0.055,
      range: 70,
      color: 0x38bdf8,
      sound: 'smg'
    },
    {
      id: 'shotgun',
      nameEn: 'SPAS-12 Shotgun',
      nameGu: 'SPAS-12 શોટગન',
      short: 'SHOTGUN',
      fireRate: 0.52,
      speed: 95,
      damage: 38,
      pellets: 5,
      spread: 0.16,
      range: 46,
      color: 0xff6b35,
      sound: 'shotgun'
    },
    {
      id: 'ak47',
      nameEn: 'AK-47 Gold',
      nameGu: 'AK-47 ગોલ્ડ',
      short: 'AK-47',
      fireRate: 0.14,
      speed: 130,
      damage: 60,
      pellets: 1,
      spread: 0.03,
      range: 92,
      color: 0xfacc15,
      sound: 'ak47'
    }
  ];

  const MISSIONS = [
    {
      id: 'reach_garage',
      type: 'reach',
      x: -70,
      z: -70,
      radius: 14,
      reward: 1500,
      titleEn: 'Reach JV Neon Garage',
      titleGu: 'JV નિયોન ગેરેજ પર પહોંચો',
      descEn: 'Grab a sports car — 0% damage, indestructible!',
      descGu: 'સ્પોર્ટ્સ કાર લો — ૦% ડેમેજ!'
    },
    {
      id: 'street_combat',
      type: 'kills',
      targetCount: 4,
      x: 70,
      z: -70,
      reward: 2500,
      titleEn: 'Take Down 4 City Raiders',
      titleGu: '૪ રેઇડર્સને મારી નાખો (ફાયરિંગ)',
      descEn: 'Use FIRE to eliminate Raiders. You can NEVER get out!',
      descGu: 'FIRE થી દુશ્મનોને ઉડાવો — તમે ક્યારેય આઉટ નહીં થાઓ!'
    },
    {
      id: 'crash_rampage',
      type: 'crashes',
      targetCount: 3,
      x: 0,
      z: 70,
      reward: 3000,
      titleEn: 'Car Crash Stunt (Smash 3 Cars)',
      titleGu: 'કાર ક્રેશ સ્ટંટ (૩ કાર ટકરાવો)',
      descEn: 'Ram cars at high speed — your car gets ZERO damage!',
      descGu: 'ફુલ સ્પીડમાં કાર ઠોકો — તમારી કારને નુકસાન નહીં થાય!'
    },
    {
      id: 'police_thrill',
      type: 'evade',
      targetSeconds: 12,
      x: -70,
      z: 70,
      reward: 4000,
      titleEn: 'Tease Police Chase (12s)',
      titleGu: 'પોલીસ પીછો ૧૨ સેકન્ડ રમો',
      descEn: 'Police chase you, but they can NEVER catch you!',
      descGu: 'પોલીસ પાછળ પડશે, પણ પકડી ક્યારેય નહીં શકે!'
    },
    {
      id: 'beach_boss',
      type: 'kills',
      targetCount: 5,
      x: 150,
      z: 20,
      reward: 5000,
      titleEn: 'Vice Beach Docks Showdown (5)',
      titleGu: 'વાઇસ બીચ ફાઇટ (૫ દુશ્મન)',
      descEn: 'Clear the beachfront squad with AK-47 or Shotgun!',
      descGu: 'વાઇસ બીચ પર ૫ દુશ્મનોને સાફ કરો!'
    },
    {
      id: 'safe_house',
      type: 'reach',
      x: 135,
      z: -135,
      radius: 15,
      reward: 6500,
      titleEn: 'Return to JV Safe House',
      titleGu: 'JV સેફ હાઉસ પર પહોંચો',
      descEn: 'Bank your cash & reset Wanted Stars!',
      descGu: 'રોકડ જમા કરો અને પોલીસ સ્ટાર ક્લિયર કરો!'
    }
  ];

  const DEFAULT_SAVE = {
    playerName: 'JEEL VAGHANI',
    cash: 5000,
    kills: 0,
    crashes: 0,
    missionsDone: 0,
    missionStep: 0,
    missionProgress: 0,
    wanted: 0,
    activeWeaponId: 'ak47',
    activeVehicleId: 'vice_turbo',
    playerX: 0,
    playerZ: 0,
    playerAngle: 0,
    twoPlayer: false,
    lang: 'en',
    soundOn: true,
    camMode: 'chase',
    playTimeSec: 0,
    lastSavedAt: ''
  };

  function getDistrict(x, z) {
    if (x > 132) return { en: 'VICE BEACH & DOCKS', gu: 'વાઇસ બીચ અને ડોક્સ' };
    if (x < -40 && z < -40) return { en: 'JV GARAGE DISTRICT', gu: 'JV ગેરેજ વિસ્તાર' };
    if (x > 40 && z < -90) return { en: 'SAFE HOUSE PALMS', gu: 'સેફ હાઉસ પામ્સ' };
    if (x < -40 && z > 40) return { en: 'METRO POLICE HQ', gu: 'પોલીસ હેડક્વાર્ટર' };
    if (Math.abs(x) < 50 && Math.abs(z) < 50) return { en: 'JV DOWNTOWN PLAZA', gu: 'JV ડાઉનટાઉન' };
    return { en: 'NEON BOULEVARD', gu: 'નિયોન રોડ' };
  }

  class OfflineDatabase {
    constructor() {
      this.db = null;
      this.state = { ...DEFAULT_SAVE };
      this.logs = [];
    }

    async init() {
      // Load fast synchronous localStorage mirror first
      try {
        const raw = localStorage.getItem(LS_KEY);
        if (raw) {
          this.state = { ...DEFAULT_SAVE, ...JSON.parse(raw) };
        }
        const rawLogs = localStorage.getItem(LOG_LS_KEY);
        if (rawLogs) {
          this.logs = JSON.parse(rawLogs);
        }
      } catch (_) {}

      // Open embedded IndexedDB inside APK WebView
      if (typeof indexedDB === 'undefined') return this.state;

      try {
        this.db = await new Promise((resolve, reject) => {
          const req = indexedDB.open(DB_NAME, DB_VERSION);
          req.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains('player_state')) {
              db.createObjectStore('player_state', { keyPath: 'id' });
            }
            if (!db.objectStoreNames.contains('activity_log')) {
              db.createObjectStore('activity_log', { keyPath: 'id', autoIncrement: true });
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });

        const stored = await this._idbGet('player_state', 'main');
        if (stored && stored.data) {
          this.state = { ...DEFAULT_SAVE, ...stored.data };
          this._syncLocalStorage();
        } else {
          await this.save(this.state);
          await this.addLog('Offline in-APK database initialized');
        }
      } catch (_) {
        // Fallback already loaded from localStorage
      }
      return this.state;
    }

    _syncLocalStorage() {
      try {
        localStorage.setItem(LS_KEY, JSON.stringify(this.state));
        localStorage.setItem(LOG_LS_KEY, JSON.stringify(this.logs.slice(0, 20)));
      } catch (_) {}
    }

    _idbGet(storeName, key) {
      return new Promise((resolve, reject) => {
        if (!this.db) return resolve(null);
        const tx = this.db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    }

    _idbPut(storeName, val) {
      return new Promise((resolve) => {
        if (!this.db) return resolve();
        try {
          const tx = this.db.transaction(storeName, 'readwrite');
          tx.objectStore(storeName).put(val);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch (_) {
          resolve();
        }
      });
    }

    async save(patch) {
      this.state = {
        ...this.state,
        ...patch,
        lastSavedAt: new Date().toISOString()
      };
      this._syncLocalStorage();
      await this._idbPut('player_state', { id: 'main', data: this.state });
    }

    async addLog(message) {
      const entry = {
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        message
      };
      this.logs.unshift(entry);
      if (this.logs.length > 20) this.logs.length = 20;
      this._syncLocalStorage();
      await this._idbPut('activity_log', entry);
    }

    async reset() {
      this.state = {
        ...DEFAULT_SAVE,
        lang: this.state.lang,
        soundOn: this.state.soundOn,
        twoPlayer: this.state.twoPlayer
      };
      this.logs = [];
      this._syncLocalStorage();
      await this.save(this.state);
      await this.addLog('New campaign started (offline DB)');
      return this.state;
    }
  }

  window.JVGameDB = {
    VEHICLES,
    WEAPONS,
    MISSIONS,
    DEFAULT_SAVE,
    getDistrict,
    store: new OfflineDatabase()
  };
})();
