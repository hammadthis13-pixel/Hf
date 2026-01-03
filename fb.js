export default {
  async fetch(request) {
    const url = new URL(request.url);
    const fbUrl = url.searchParams.get('url');

    // 1. Headers & CORS Setup (Same as your YouTube script)
    const headers = {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers });
    }

    // 2. Validation
    if (!fbUrl || !/facebook\.com|fb\.watch|fb\.com|fb\.gg/.test(fbUrl)) {
      return new Response(
        JSON.stringify({
          status: 'error',
          message: 'Invalid or missing Facebook URL',
          channel: '@old_studio786'
        }, null, 2),
        { status: 400, headers }
      );
    }

    try {
      // Method 1: Cobalt API (Sabse reliable aur fast open-source method)
      // Yeh method generally HD videos nikal leta hai jab direct scraping block ho.
      const result1 = await fetchViaCobalt(fbUrl);
      if (result1) return successResponse(result1, headers);

      // Method 2: Direct Page Scraping (HD/SD Regex Match)
      // Agar API fail ho, to hum khud page ka HTML laakar regex se link dhundenge.
      const result2 = await scrapeFacebookDirect(fbUrl);
      if (result2) return successResponse(result2, headers);

      // Method 3: GetFvid Logic (Alternative scraping)
      const result3 = await scrapeAlternative(fbUrl);
      if (result3) return successResponse(result3, headers);

    } catch (err) {
      console.log('Main Execution Error:', err.message);
    }

    // 3. Final Fallback (Agar sab fail ho jaye)
    // Jaise aapne YouTube script mein ssyoutube aur y2mate diya tha.
    return new Response(
      JSON.stringify({
        status: 'info',
        message: 'Direct extraction failed. Use these tools:',
        original_url: fbUrl,
        direct_tools: [
          `https://fdown.net/index.php?url=${fbUrl}`,
          `https://snapsave.app/#url=${fbUrl}`,
          `https://getfvid.com/downloader?url=${fbUrl}`
        ],
        channel: '@old_studio786'
      }, null, 2),
      { headers }
    );
  }
};

// Helper to format success response consistently
function successResponse(data, headers) {
  // Adding your channel tag as requested
  data.channel = '@old_studio786';
  return new Response(JSON.stringify(data, null, 2), { headers });
}

// Method 1: Cobalt API (High Success Rate)
async function fetchViaCobalt(url) {
  try {
    const response = await fetch('https://co.wuk.sh/api/json', {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        url: url,
        vCodec: "h264",
        vQuality: "max",
        aFormat: "mp3",
        isAudioOnly: false
      })
    });

    if (response.ok) {
      const data = await response.json();
      
      // Cobalt kabhi 'url' deta hai, kabhi 'picker' array (multiple qualities ke liye)
      if (data.url) {
        return {
          status: 'success',
          video: data.url,
          title: data.filename || 'Facebook Video',
          type: 'video',
          quality: 'HD',
          source: 'cobalt-api'
        };
      } else if (data.picker && data.picker.length > 0) {
        // Agar multiple qualities hain, to pehli wali (best) utha lo
        return {
          status: 'success',
          video: data.picker[0].url,
          title: 'Facebook Video',
          type: 'video',
          quality: 'HD',
          source: 'cobalt-picker'
        };
      }
    }
  } catch (e) {
    console.log('Cobalt Method Failed:', e.message);
  }
  return null;
}

// Method 2: Direct Page Scraping (Regex Hunter)
async function scrapeFacebookDirect(url) {
  try {
    // Facebook mobile redirects se deal karne ke liye
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Sec-Fetch-Site': 'none'
      },
      redirect: 'follow' // Zaroori hai fb.watch links ke liye
    });

    if (!response.ok) return null;

    const html = await response.text();

    // 1. Title nikalne ki koshish
    let title = 'Facebook Video';
    const titleMatch = html.match(/<title>(.*?)<\/title>/) || html.match(/og:title"\s*content="([^"]+)"/);
    if (titleMatch) title = titleMatch[1].replace(' | Facebook', '');

    // 2. Video Link Patterns (HD first)
    // Facebook ka HTML structure badalta rehta hai, hum common patterns check karenge
    let videoUrl = null;
    let quality = 'SD';

    // Pattern A: playable_url_quality_hd
    const hdMatch = html.match(/"playable_url_quality_hd":"([^"]+)"/);
    if (hdMatch) {
      videoUrl = JSON.parse(`"${hdMatch[1]}"`); // Unescape JSON string
      quality = 'HD';
    } 
    // Pattern B: playable_url (SD)
    else {
      const sdMatch = html.match(/"playable_url":"([^"]+)"/);
      if (sdMatch) {
        videoUrl = JSON.parse(`"${sdMatch[1]}"`);
        quality = 'SD';
      }
    }

    // Pattern C: og:video fallback
    if (!videoUrl) {
      const metaMatch = html.match(/property="og:video"\s*content="([^"]+)"/);
      if (metaMatch) {
        videoUrl = metaMatch[1].replace(/&amp;/g, '&');
      }
    }

    if (videoUrl) {
      return {
        status: 'success',
        video: videoUrl,
        title: title,
        thumbnail: extractThumbnail(html),
        quality: quality,
        source: 'direct-scraping'
      };
    }

  } catch (e) {
    console.log('Direct Scraping Failed:', e.message);
  }
  return null;
}

// Helper: Thumbnail Extractor
function extractThumbnail(html) {
  const match = html.match(/property="og:image"\s*content="([^"]+)"/);
  return match ? match[1].replace(/&amp;/g, '&') : null;
}

// Method 3: Simple Alternative API Wrapper
async function scrapeAlternative(url) {
    // Kabhi kabhi simple OEmbed data bhi link de deta hai
    // Ya phir hum ek simple fetch try kar sakte hain mobile user agent se
    try {
        const response = await fetch(url, {
             headers: {
                'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 13_2_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.0.3 Mobile/15E148 Safari/604.1'
             },
             redirect: 'follow'
        });
        // Mobile view mein source code different hota hai, kabhi kabhi wahan link aasaani se mil jata hai
        // Lekin complexity bachane ke liye abhi hum upar wale 2 methods par rely karenge.
        return null;
    } catch(e) {
        return null;
    }
}
