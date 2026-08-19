import { Channel, SliderItem } from '../types';
import CryptoJS from 'crypto-js';

const API_V6_BASE = "https://web.jazztv.pk/alpha/api_gateway/v6/web/";
const API_V3_BASE = "https://web.jazztv.pk/alpha/api_gateway/v3/web/";
const PHP_GATEWAY = "https://jazztv.pk/alpha/api_gateway/index.php/media/";

// --- Global Variable to store token temporarily ---
let cachedToken: string | null = null;

// --- Decryption Logic ---
function decryptAes(text: string): any {
  if (!text || typeof text !== 'string') return null;
  const keyStr = "gTOwkDMjlDZ0EjY58GcsVWM4oGOllnd4VzN3UmZsBHc"; 
  const decodeKey = (str: string) => {
      let reversed = "";
      for (let i = str.length - 1; i >= 0; i--) reversed += str[i];
      try { return atob(reversed); } catch(e) { return ""; }
  };
  const key = decodeKey(keyStr);
  const iv = "fpmjlrbhpljoennm";
  try {
    const ct = CryptoJS.enc.Hex.parse(text);
    const decrypted = CryptoJS.AES.decrypt({ ciphertext: ct }, CryptoJS.enc.Utf8.parse(key), { iv: CryptoJS.enc.Utf8.parse(iv) });
    const decryptedStr = decrypted.toString(CryptoJS.enc.Utf8);
    return JSON.parse(decryptedStr);
  } catch (e) { return null; }
}

// --- Automatic Guest Token Generator ---
const getAuthToken = async (): Promise<string> => {
    if (cachedToken) return cachedToken;

    try {
        const deviceId = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
            var r = Math.random() * 16 | 0, v = c == 'x' ? r : (r & 0x3 | 0x8);
            return v.toString(16);
        });

        console.log("Generating New Guest Token...");

        const response = await fetch(`${API_V6_BASE}auth/guest-login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                device_id: deviceId,
                platform: "web"
            })
        });

        const json = await response.json();
        const data = decryptAes(json.eData);

        if (data && data.access_token) {
            cachedToken = data.access_token;
            return data.access_token;
        }
    } catch (e) {
        console.error("Auto Auth Failed:", e);
    }
    
    return "";
};

// --- FIXED: fetchGenrePrograms with correct endpoint ---
export const fetchGenrePrograms = async (genre: string): Promise<Channel[]> => {
    const token = await getAuthToken();
    try {
        console.log(`Fetching genre programs for: ${genre}`);
        
        // Use the correct v6 endpoint
        const response = await fetch(`${API_V6_BASE}genre-programs-carousal`, {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json', 
                'Authorization': `Bearer ${token}` 
            },
            body: JSON.stringify({ 
                genre_slug: genre, 
                project_id: "2", 
                platform: "web" 
            })
        });
        
        const json = await response.json();
        console.log('Genre API Response:', json);
        
        let data = null;
        if (json.eData) {
            data = decryptAes(json.eData);
            console.log('Decrypted Genre Data:', data);
        } else {
            data = json;
        }
        
        // Try multiple paths to get programs
        let programs = [];
        if (data?.data?.programData) {
            programs = data.data.programData;
        } else if (data?.data?.programs) {
            programs = data.data.programs;
        } else if (data?.data?.channels) {
            programs = data.data.channels;
        } else if (Array.isArray(data?.data)) {
            programs = data.data;
        } else if (Array.isArray(data)) {
            programs = data;
        } else if (data?.data && typeof data.data === 'object') {
            // Search for any array in data.data
            for (let key in data.data) {
                if (Array.isArray(data.data[key]) && data.data[key].length > 0) {
                    programs = data.data[key];
                    break;
                }
            }
        }
        
        console.log('Extracted Programs:', programs);
        
        return programs.map((p: any) => ({
            id: `gen-${p.slug || p.id || p.programId || Math.random()}`,
            name: p.name || p.title || p.programName || p.program_name || 'Channel',
            logo: p.portrait_poster || p.image || p.logo || p.poster || p.landscape_poster || 'https://via.placeholder.com/150',
            slug: p.slug || p.channelSlug || '',
            type: p.type || 'vod'
        }));
    } catch (e) { 
        console.error(`Error fetching genre ${genre}:`, e);
        return []; 
    }
};

// --- fetchHomeSections ---
export const fetchHomeSections = async () => {
  const token = await getAuthToken();
  try {
    const response = await fetch(`${API_V6_BASE}home-programs-carousal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ user_id: "0", project_id: "2", platform: "web" })
    });
    const json = await response.json();
    const data = decryptAes(json.eData);
    
    let slider = (data?.data?.slider || []).map((item: any) => ({
        id: `slide-${item.id || item.programId || Math.random()}`,
        title: item.channelName || item.name || item.title,
        thumbnail: item.image || item.thumbnail || item.poster || item.portrait_poster || "",
        slug: item.channelSlug || item.slug,
        type: item.type || 'channel'
    }));
    
    // Also try to get slider from data.slider if available
    if (data?.slider) {
        slider = data.slider.map((item: any) => ({
            id: `slide-${item.id || Math.random()}`,
            title: item.title || item.name || '',
            thumbnail: item.image || item.thumbnail || '',
            slug: item.slug || '',
            type: item.type || 'channel'
        }));
    }
    
    return {
      slider: slider,
      chunks: data?.data?.chunks || data?.chunks || []
    };
  } catch (e) { 
    console.error('Home sections error:', e);
    return { slider: [], chunks: [] }; 
  }
};

// --- fetchJazzChannels ---
export const fetchJazzChannels = async (): Promise<Channel[]> => {
  const token = await getAuthToken();
  try {
    const response = await fetch(`${API_V3_BASE}live-tv`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
      body: JSON.stringify({ project_id: "2", platform: "web" }),
    });
    const json = await response.json();
    const data = decryptAes(json.eData);
    let channels = data?.data?.channels || [];

    if (channels.length === 0) {
        const fallback = await fetch(`${API_V6_BASE}genre-programs-carousal`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ genre_slug: 'live-tv', project_id: "2", platform: "web" })
        });
        const fallbackJson = await fallback.json();
        const fallbackData = decryptAes(fallbackJson.eData);
        channels = fallbackData?.data?.programData || fallbackData?.data?.programs || [];
    }

    return channels.map((ch: any) => ({
      id: `jazz-${ch.id || ch.channelId || ch.programId}`,
      name: ch.channelName || ch.name || ch.title,
      logo: ch.logo || ch.image || ch.portrait_poster || ch.landscape_poster,
      slug: ch.channelSlug || ch.slug,
      type: 'channel'
    }));
  } catch (error) { 
    console.error("Fetch Jazz Error:", error);
    return []; 
  }
};

// --- fetchChannelUrl ---
export const fetchChannelUrl = async (slug: string, type: string = 'channel'): Promise<string> => {
  try {
    const response = await fetch(`${PHP_GATEWAY}get-channel-url`, {
      method: "POST",
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        "slug": slug,
        "phone_details": navigator.userAgent,
        "ip": "",
        "type": type === 'movie' || type === 'vod' || type === 'episode' ? 'vod' : 'channel',
        "user_id": "0",
        "mobile": "0"
      })
    });
    const json = await response.json();
    const data = decryptAes(json.eData);
    return data?.data?.ChannelStreamingUrls || data?.data?.HlsUrl || data?.ChannelStreamingUrls || data?.HlsUrl || "";
  } catch (e) { return ""; }
};

// --- triggerAutoPost ---
export const triggerAutoPost = async () => {
    const token = await getAuthToken();
    try {
        await fetch(`${API_V6_BASE}genre-programs-carousal`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ genre_slug: 'live-tv', project_id: "2", platform: "web" })
        });
    } catch (e) { /* ignore error */ }
};
