/* 歌詞頁：預設歌曲資料（神本為大）與排版預設值。一般 script（非 module），載入順序不能換。 */
    // =========================================================================
    // 預設資料：精確採用範本檔案《神本為大》（DEFAULT_SONG 保留一份原始內容，離開新增歌曲時回到這首）
    // =========================================================================
    let currentSong = {
      title: "【神本為大】",
      sections: [
        {
          label: "Verse",
          lines: [
            "耶和華本為大 該受大讚美",
            "祂名何等偉大 能力存到永遠",
            "在祂隱密處是 何等的安穩",
            "祂是信實全能神 永遠在身旁"
          ]
        },
        {
          label: "Chorus",
          lines: [
            "神是應當稱頌 祂能力已彰顯",
            "祂已恩待我們 向我們大施慈愛",
            "我主祂已興起 要施恩給我們",
            "神是應當稱頌 祂名配得讚美",
            "耶穌是全能的神"
          ]
        }
      ]
    };    const DEFAULT_SONG = JSON.parse(JSON.stringify(currentSong));


    let currentFormat = 'A3'; // A2 為相容舊版的內部代碼，畫面顯示 A3 橫向多拼
    let currentFontSizeA4 = 38; // pt (A4 直向版面最大值)
    let currentFontSizeA3 = 56; // pt (A3 直向版面最大值)
    let currentFontSizeA2 = 86; // pt (A3 橫向多拼預設值，張數不設限)
    let keepSectionsTogether = false; // 預設不勾：從目前頁剩餘空間直接續排；勾選時優先整段同頁
    // A4 / A3 / A2（A3 多拼）各自保留一份段落與字級：切換紙張不會互相影響；搜尋新歌時才重設。
    const DEFAULT_FONT = { A4: 38, A3: 56, A2: 86 };
    const DEFAULT_LINE_HEIGHT = 1.25;
    const lineHeights = { A4: DEFAULT_LINE_HEIGHT, A3: DEFAULT_LINE_HEIGHT, A2: DEFAULT_LINE_HEIGHT };
    const currentLineHeight = () => lineHeights[currentFormat] || DEFAULT_LINE_HEIGHT;
    const LAYOUT_FORMATS = ['A4', 'A3', 'A2'];
    const cloneSections = secs => (secs || []).map(sec => ({ label: sec.label, lines: sec.lines.slice() }));
    function ensureFormatCopies(song) {
      if (!song.byFormat) {
        song.byFormat = {};
        for (const f of LAYOUT_FORMATS) song.byFormat[f] = f === currentFormat ? song.sections : cloneSections(song.sections);
      }
      song.sections = song.byFormat[currentFormat];
    }
    function resetLayoutDefaults() {
      currentFontSizeA4 = DEFAULT_FONT.A4; currentFontSizeA3 = DEFAULT_FONT.A3; currentFontSizeA2 = DEFAULT_FONT.A2;
      for (const f of LAYOUT_FORMATS) lineHeights[f] = DEFAULT_LINE_HEIGHT;
      keepSectionsTogether = false;
      syncLayoutControls();
    }
    function syncLayoutControls() {
      const v = currentFormat === 'A4' ? currentFontSizeA4 : currentFormat === 'A3' ? currentFontSizeA3 : currentFontSizeA2;
      const slider = document.getElementById('fontSizeSlider'), display = document.getElementById('fontSizeDisplay');
      if (slider) slider.value = v;
      if (display) display.innerText = `${v} pt`;
      const keep = document.getElementById('keepSectionTogether');
      if (keep) keep.checked = keepSectionsTogether;
      syncLineHeightControl();
    }
    // 歌詞內容雜湊：預設排版存檔時記下，之後歌詞被改過就不套用舊段落（字級仍套用）。
    function lyricsBasis(text) {
      const t = String(text || '').normalize('NFKC').replace(/\s+/g, '');
      let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
      return t.length + '-' + h.toString(16);
    }

    // =========================================================================
