export interface KiranaItem {
  id: string;
  name: string;
  category: KiranaCategory;
  unit: string;
  aliases?: string[];
}

export type KiranaCategory =
  | 'Dal & Pulses'
  | 'Atta, Rice & Grains'
  | 'Whole Spices (Khada Masala)'
  | 'Powdered & Blended Masalas'
  | 'Dry Fruits & Seeds'
  | 'Sugar, Salt, Tea & Kitchen'
  | 'Dairy, Eggs & Bakery'
  | 'Noodles & Instant Food'
  | 'Bath Soaps'
  | 'Detergents & Laundry'
  | 'Hair Care'
  | 'Oral Care (Toothpaste)'
  | 'Cleaning & Household';

export const KIRANA_CATEGORIES: KiranaCategory[] = [
  'Dal & Pulses',
  'Atta, Rice & Grains',
  'Whole Spices (Khada Masala)',
  'Powdered & Blended Masalas',
  'Dry Fruits & Seeds',
  'Sugar, Salt, Tea & Kitchen',
  'Dairy, Eggs & Bakery',
  'Noodles & Instant Food',
  'Bath Soaps',
  'Detergents & Laundry',
  'Hair Care',
  'Oral Care (Toothpaste)',
  'Cleaning & Household',
];

export const KIRANA_ITEMS: KiranaItem[] = [
  // ── Dal & Pulses (14) ───────────────────────────────────────────
  { id: 'masoor-dal', name: 'Masoor Dal', category: 'Dal & Pulses', unit: 'kg', aliases: ['masoor', 'masur', 'lal dal', 'red lentil'] },
  { id: 'mung-dal', name: 'Mung Dal', category: 'Dal & Pulses', unit: 'kg', aliases: ['moong dal', 'mung', 'dhuli moong', 'peeli dal'] },
  { id: 'toor-dal', name: 'Toor Dal', category: 'Dal & Pulses', unit: 'kg', aliases: ['toor', 'tur', 'tuvar dal', 'arhar dal'] },
  { id: 'chana-dal', name: 'Chana Dal', category: 'Dal & Pulses', unit: 'kg', aliases: ['chana', 'bengal gram', 'harbhara dal'] },
  { id: 'urad-dal', name: 'Urad Dal', category: 'Dal & Pulses', unit: 'kg', aliases: ['urad', 'udid dal', 'white urad', 'black gram'] },
  { id: 'mung', name: 'Mung (Whole Green Moong)', category: 'Dal & Pulses', unit: 'kg', aliases: ['mung', 'moong', 'sabut moong', 'green moong', 'hari moong'] },
  { id: 'loba', name: 'Loba (Lobia)', category: 'Dal & Pulses', unit: 'kg', aliases: ['loba', 'lobia', 'chawli', 'raungi', 'black eyed peas'] },
  { id: 'vatana', name: 'Vatana (Dry Peas)', category: 'Dal & Pulses', unit: 'kg', aliases: ['vatana', 'watana', 'dry peas', 'matar', 'safed matar'] },
  { id: 'muknya', name: 'Muknya', category: 'Dal & Pulses', unit: 'kg', aliases: ['muknya', 'mukni', 'chunni', 'broken pulse'] },
  { id: 'chana', name: 'Chana (Kala Chana)', category: 'Dal & Pulses', unit: 'kg', aliases: ['chana', 'kala chana', 'deshi chana', 'black chana', 'harbhara'] },
  { id: 'kabuli-chana', name: 'Kabuli Chana', category: 'Dal & Pulses', unit: 'kg', aliases: ['kabuli chana', 'chole', 'safed chana', 'chickpea'] },
  { id: 'rajma', name: 'Rajma', category: 'Dal & Pulses', unit: 'kg', aliases: ['rajma', 'kidney beans', 'chitra rajma', 'red rajma'] },
  { id: 'shenga', name: 'Shenga (Peanuts)', category: 'Dal & Pulses', unit: 'kg', aliases: ['shenga', 'shengdana', 'moongfali', 'mungfali', 'peanuts', 'groundnut'] },
  { id: 'phutane', name: 'Phutane (Roasted Chana)', category: 'Dal & Pulses', unit: 'kg', aliases: ['phutane', 'futane', 'roasted chana', 'bhuna chana', 'dalia'] },

  // ── Atta, Rice & Grains (12) ────────────────────────────────────
  { id: 'wheat-atta', name: 'Wheat Atta', category: 'Atta, Rice & Grains', unit: 'kg', aliases: ['wheat atta', 'atta', 'aata', 'gehu atta', 'chakki atta'] },
  { id: 'wheat', name: 'Wheat', category: 'Atta, Rice & Grains', unit: 'kg', aliases: ['wheat', 'gehu', 'gahu'] },
  { id: 'rice', name: 'Rice', category: 'Atta, Rice & Grains', unit: 'kg', aliases: ['rice', 'chawal', 'tandul', 'kolam', 'sona masoori'] },
  { id: 'basmati', name: 'Basmati Rice', category: 'Atta, Rice & Grains', unit: 'kg', aliases: ['basmati', 'basmati rice', 'biryani rice', 'chawal'] },
  { id: 'kanki', name: 'Kanki (Broken Rice)', category: 'Atta, Rice & Grains', unit: 'kg', aliases: ['kanki', 'kanaki', 'broken rice', 'tukda chawal'] },
  { id: 'avlaki', name: 'Avlaki (Poha)', category: 'Atta, Rice & Grains', unit: 'kg', aliases: ['avlaki', 'avalakki', 'poha', 'pohe', 'flattened rice'] },
  { id: 'maida', name: 'Maida', category: 'Atta, Rice & Grains', unit: 'kg', aliases: ['maida', 'refined flour', 'all purpose flour'] },
  { id: 'besan', name: 'Besan', category: 'Atta, Rice & Grains', unit: 'kg', aliases: ['besan', 'gram flour', 'chana atta'] },
  { id: 'cornflour-atta', name: 'Cornflour Atta', category: 'Atta, Rice & Grains', unit: 'kg', aliases: ['cornflour atta', 'cornflour', 'corn flour', 'cornstarch', 'makka atta'] },
  { id: 'mota-rawa', name: 'Mota Rawa (Coarse Sooji)', category: 'Atta, Rice & Grains', unit: 'kg', aliases: ['mota rawa', 'mota rava', 'rava', 'sooji', 'suji', 'semolina'] },
  { id: 'barik-rawa', name: 'Barik Rawa (Fine Sooji)', category: 'Atta, Rice & Grains', unit: 'kg', aliases: ['barik rawa', 'barik rava', 'chiroti rava', 'fine sooji', 'suji'] },
  { id: 'sabudane', name: 'Sabudane (Sago)', category: 'Atta, Rice & Grains', unit: 'kg', aliases: ['sabudane', 'sabudana', 'sago', 'tapioca', 'upvas'] },

  // ── Whole Spices (Khada Masala) (17) ────────────────────────────
  { id: 'lavang', name: 'Lavang (Cloves)', category: 'Whole Spices (Khada Masala)', unit: 'packet', aliases: ['lavang', 'laung', 'cloves'] },
  { id: 'shajeera', name: 'Shajeera', category: 'Whole Spices (Khada Masala)', unit: 'packet', aliases: ['shajeera', 'shahi jeera', 'shah jeera', 'caraway'] },
  { id: 'jeera', name: 'Jeera (Cumin Seeds)', category: 'Whole Spices (Khada Masala)', unit: 'packet', aliases: ['jeera', 'jira', 'zeera', 'cumin'] },
  { id: 'dalchini', name: 'Dalchini (Cinnamon)', category: 'Whole Spices (Khada Masala)', unit: 'packet', aliases: ['dalchini', 'taj', 'cinnamon'] },
  { id: 'elachi', name: 'Elachi (Green Cardamom)', category: 'Whole Spices (Khada Masala)', unit: 'packet', aliases: ['elachi', 'elaichi', 'ilaychi', 'hari elaichi', 'green cardamom'] },
  { id: 'badi-elachi', name: 'Badi Elachi (Black Cardamom)', category: 'Whole Spices (Khada Masala)', unit: 'packet', aliases: ['badi elachi', 'badi elaichi', 'black cardamom', 'moti elaichi'] },
  { id: 'javetri', name: 'Javetri (Mace)', category: 'Whole Spices (Khada Masala)', unit: 'packet', aliases: ['javetri', 'javitri', 'mace', 'jaypatri'] },
  { id: 'star-phool', name: 'Star Phool (Star Anise)', category: 'Whole Spices (Khada Masala)', unit: 'packet', aliases: ['star phool', 'star anise', 'chakra phool', 'badiyan'] },
  { id: 'raya', name: 'Raya (Mustard Seeds)', category: 'Whole Spices (Khada Masala)', unit: 'packet', aliases: ['raya', 'rai', 'mohri', 'sarson', 'mustard seeds'] },
  { id: 'badi-saunf', name: 'Badi Saunf (Fennel Seeds)', category: 'Whole Spices (Khada Masala)', unit: 'packet', aliases: ['badi saunf', 'saunf', 'badi shop', 'variyali', 'fennel'] },
  { id: 'ajwain', name: 'Ajwain', category: 'Whole Spices (Khada Masala)', unit: 'packet', aliases: ['ajwain', 'ajwan', 'ova', 'omam', 'carom seeds'] },
  { id: 'methi', name: 'Methi (Fenugreek Seeds)', category: 'Whole Spices (Khada Masala)', unit: 'packet', aliases: ['methi', 'methi dana', 'fenugreek seeds'] },
  { id: 'havej', name: 'Havej (Coriander Seeds)', category: 'Whole Spices (Khada Masala)', unit: 'packet', aliases: ['havej', 'haveeja', 'havesh', 'dhaniya', 'dhana', 'coriander seeds'] },
  { id: 'jafal', name: 'Jafal (Nutmeg)', category: 'Whole Spices (Khada Masala)', unit: 'packet', aliases: ['jafal', 'jaiphal', 'jayphal', 'nutmeg'] },
  { id: 'til', name: 'Til (Sesame Seeds)', category: 'Whole Spices (Khada Masala)', unit: 'packet', aliases: ['til', 'sesame', 'safed til', 'black til'] },
  { id: 'amli', name: 'Amli (Tamarind)', category: 'Whole Spices (Khada Masala)', unit: 'packet', aliases: ['amli', 'imli', 'chinch', 'tamarind'] },
  { id: 'patroli', name: 'Patroli', category: 'Whole Spices (Khada Masala)', unit: 'packet', aliases: ['patroli', 'patra', 'patta', 'patrel', 'khada masala'] },

  // ── Powdered & Blended Masalas (11) ─────────────────────────────
  { id: 'haldi', name: 'Haldi (Turmeric Powder)', category: 'Powdered & Blended Masalas', unit: 'packet', aliases: ['haldi', 'halad', 'turmeric'] },
  { id: 'mirchi', name: 'Mirchi (Red Chilli Powder)', category: 'Powdered & Blended Masalas', unit: 'packet', aliases: ['mirchi', 'lal mirch', 'chilli powder', 'tikhat'] },
  { id: 'havej-powder', name: 'Havej Powder (Coriander Powder)', category: 'Powdered & Blended Masalas', unit: 'packet', aliases: ['havej powder', 'dhaniya powder', 'dhana powder', 'coriander powder'] },
  { id: 'chicken-masala', name: 'Chicken Masala', category: 'Powdered & Blended Masalas', unit: 'packet', aliases: ['chicken massala', 'chicken masala', 'everest', 'mdh'] },
  { id: 'mutton-masala', name: 'Mutton Masala', category: 'Powdered & Blended Masalas', unit: 'packet', aliases: ['mutton masala', 'meat masala', 'gosht masala'] },
  { id: 'biryani-masala', name: 'Biryani Masala', category: 'Powdered & Blended Masalas', unit: 'packet', aliases: ['biryani masala', 'pulav masala', 'pulao masala'] },
  { id: 'chat-masala', name: 'Chat Masala', category: 'Powdered & Blended Masalas', unit: 'packet', aliases: ['chat masala', 'chaat masala'] },
  { id: 'sambar-masala', name: 'Sambar Masala', category: 'Powdered & Blended Masalas', unit: 'packet', aliases: ['sambar masala', 'sambhar masala'] },
  { id: 'pav-bhaji-masala', name: 'Pav Bhaji Masala', category: 'Powdered & Blended Masalas', unit: 'packet', aliases: ['pav bhaji masala', 'pavbhaji'] },
  { id: 'kitchen-king', name: 'Kitchen King Masala', category: 'Powdered & Blended Masalas', unit: 'packet', aliases: ['kitchen king', 'sabji masala'] },
  { id: 'kasturi-methi', name: 'Kasturi Methi (Kasuri Methi)', category: 'Powdered & Blended Masalas', unit: 'packet', aliases: ['kasturi methi', 'kasuri methi', 'dry methi'] },

  // ── Dry Fruits & Seeds (8) ──────────────────────────────────────
  { id: 'kaju', name: 'Kaju (Cashews)', category: 'Dry Fruits & Seeds', unit: 'packet', aliases: ['kaju', 'cashew', 'cashews'] },
  { id: 'badam', name: 'Badam (Almonds)', category: 'Dry Fruits & Seeds', unit: 'packet', aliases: ['badam', 'almond', 'almonds'] },
  { id: 'charoli', name: 'Charoli (Chironji)', category: 'Dry Fruits & Seeds', unit: 'packet', aliases: ['charoli', 'chironji', 'chiraunji'] },
  { id: 'pista', name: 'Pista (Pistachios)', category: 'Dry Fruits & Seeds', unit: 'packet', aliases: ['pista', 'pistachio', 'pistachios'] },
  { id: 'akhrot', name: 'Akhrot (Walnuts)', category: 'Dry Fruits & Seeds', unit: 'packet', aliases: ['akhrot', 'walnut', 'walnuts'] },
  { id: 'khajur', name: 'Khajur (Dates)', category: 'Dry Fruits & Seeds', unit: 'packet', aliases: ['khajur', 'khajoor', 'dates'] },
  { id: 'khupra', name: 'Khupra (Dry Coconut)', category: 'Dry Fruits & Seeds', unit: 'packet', aliases: ['khupra', 'khopra', 'copra', 'dry coconut', 'nariyal', 'gola'] },
  { id: 'magaz', name: 'Magaz (Melon Seeds)', category: 'Dry Fruits & Seeds', unit: 'packet', aliases: ['magaz', 'magaj', 'melon seeds', 'char magaz', 'tarbuj beej'] },

  // ── Sugar, Salt, Tea & Kitchen (7) ──────────────────────────────
  { id: 'sugar', name: 'Sugar', category: 'Sugar, Salt, Tea & Kitchen', unit: 'kg', aliases: ['sugar', 'cheeni', 'chini', 'shakkar', 'sakhar'] },
  { id: 'goud', name: 'Goud (Jaggery / Gud)', category: 'Sugar, Salt, Tea & Kitchen', unit: 'kg', aliases: ['goud', 'gud', 'gur', 'gul', 'jaggery', 'bella'] },
  { id: 'crystal-salt', name: 'Crystal Salt', category: 'Sugar, Salt, Tea & Kitchen', unit: 'kg', aliases: ['crystal salt', 'mota namak', 'khada namak', 'rock salt', 'kallu uppu'] },
  { id: 'powder-salt', name: 'Powder Salt', category: 'Sugar, Salt, Tea & Kitchen', unit: 'kg', aliases: ['powder salt', 'namak', 'tata salt', 'iodized salt', 'table salt'] },
  { id: 'tea', name: 'Tea', category: 'Sugar, Salt, Tea & Kitchen', unit: 'packet', aliases: ['tea', 'chai', 'chai patti', 'chaha', 'red label', 'wagh bakri', 'tata tea'] },
  { id: 'food-color', name: 'Food Color', category: 'Sugar, Salt, Tea & Kitchen', unit: 'packet', aliases: ['food color', 'food colour', 'rang', 'kesar color', 'biryani color'] },
  { id: 'soda', name: 'Soda (Cooking / Baking Soda)', category: 'Sugar, Salt, Tea & Kitchen', unit: 'packet', aliases: ['soda', 'baking soda', 'meetha soda', 'khane ka soda'] },

  // ── Dairy, Eggs & Bakery (6) ────────────────────────────────────
  { id: 'milk', name: 'Milk', category: 'Dairy, Eggs & Bakery', unit: 'packet', aliases: ['milk', 'doodh', 'dudh', 'amul', 'nandini'] },
  { id: 'butter', name: 'Butter', category: 'Dairy, Eggs & Bakery', unit: 'packet', aliases: ['butter', 'amul butter', 'makhan', 'makkhan'] },
  { id: 'egg', name: 'Egg', category: 'Dairy, Eggs & Bakery', unit: 'pcs', aliases: ['egg', 'eggs', 'anda', 'ande'] },
  { id: 'bread', name: 'Bread', category: 'Dairy, Eggs & Bakery', unit: 'packet', aliases: ['bread', 'double roti', 'pav'] },
  { id: 'toast', name: 'Toast (Rusk)', category: 'Dairy, Eggs & Bakery', unit: 'packet', aliases: ['toast', 'rusk', 'suji rusk', 'milk toast'] },
  { id: 'khari', name: 'Khari', category: 'Dairy, Eggs & Bakery', unit: 'packet', aliases: ['khari', 'puff', 'khari biscuit'] },

  // ── Noodles & Instant Food (2) ──────────────────────────────────
  { id: 'magi', name: 'Maggi', category: 'Noodles & Instant Food', unit: 'packet', aliases: ['magi', 'maggi', 'maggie', 'noodles'] },
  { id: 'yipee', name: 'Yippee', category: 'Noodles & Instant Food', unit: 'packet', aliases: ['yipee', 'yippee', 'sunfeast', 'noodles'] },

  // ── Bath Soaps (11) ─────────────────────────────────────────────
  { id: 'godrej-no-1', name: 'Godrej No. 1 Soap', category: 'Bath Soaps', unit: 'pcs', aliases: ['godrej no 1', 'godrej', 'no 1 soap', 'sabun'] },
  { id: 'santoor', name: 'Santoor Soap', category: 'Bath Soaps', unit: 'pcs', aliases: ['santoor', 'sabun', 'soap'] },
  { id: 'lux', name: 'Lux Soap', category: 'Bath Soaps', unit: 'pcs', aliases: ['lux', 'sabun', 'soap'] },
  { id: 'lifebuoy', name: 'Lifebuoy Soap', category: 'Bath Soaps', unit: 'pcs', aliases: ['lifebouy', 'lifebuoy', 'sabun', 'soap'] },
  { id: 'medimix', name: 'Medimix Soap', category: 'Bath Soaps', unit: 'pcs', aliases: ['medimix', 'ayurvedic soap', 'sabun'] },
  { id: 'mysore-sandal', name: 'Mysore Sandal Soap', category: 'Bath Soaps', unit: 'pcs', aliases: ['mysoresandal', 'mysore sandal', 'sandal soap', 'sabun'] },
  { id: 'liril', name: 'Liril Soap', category: 'Bath Soaps', unit: 'pcs', aliases: ['liril', 'lime soap', 'sabun'] },
  { id: 'margo', name: 'Margo Soap', category: 'Bath Soaps', unit: 'pcs', aliases: ['margo', 'neem soap', 'sabun'] },
  { id: 'dove', name: 'Dove Soap', category: 'Bath Soaps', unit: 'pcs', aliases: ['dove', 'beauty bar', 'sabun'] },
  { id: 'pears', name: 'Pears Soap', category: 'Bath Soaps', unit: 'pcs', aliases: ['pears', 'glycerin soap', 'sabun'] },
  { id: 'dettol', name: 'Dettol Soap', category: 'Bath Soaps', unit: 'pcs', aliases: ['detol', 'dettol', 'antiseptic soap', 'sabun'] },

  // ── Detergents & Laundry (9) ────────────────────────────────────
  { id: 'tide', name: 'Tide Detergent', category: 'Detergents & Laundry', unit: 'packet', aliases: ['tide', 'surf', 'washing powder', 'detergent'] },
  { id: 'more-light', name: 'More Light Detergent', category: 'Detergents & Laundry', unit: 'packet', aliases: ['more light', 'morelight', 'washing powder', 'detergent'] },
  { id: 'ariel', name: 'Ariel Detergent', category: 'Detergents & Laundry', unit: 'packet', aliases: ['ariel', 'washing powder', 'detergent'] },
  { id: 'rin-soap', name: 'Rin Soap', category: 'Detergents & Laundry', unit: 'pcs', aliases: ['rin soap', 'rin', 'rin bar', 'kapde ka sabun'] },
  { id: 'wheel-soap', name: 'Wheel Soap', category: 'Detergents & Laundry', unit: 'pcs', aliases: ['wheel soap', 'wheel', 'wheel bar', 'kapde ka sabun'] },
  { id: 'power-soap', name: 'Power Soap', category: 'Detergents & Laundry', unit: 'pcs', aliases: ['power soap', 'power', 'power bar', 'detergent soap'] },
  { id: 'fighter', name: 'Fighter Detergent', category: 'Detergents & Laundry', unit: 'pcs', aliases: ['fighter', 'fighter soap', 'stain fighter', 'detergent'] },
  { id: 'vp-soap', name: 'VP Soap', category: 'Detergents & Laundry', unit: 'pcs', aliases: ['vp', 'vp soap', 'vp detergent', 'soap'] },
  { id: 'comfort', name: 'Comfort Fabric Conditioner', category: 'Detergents & Laundry', unit: 'bottle', aliases: ['comfort', 'fabric softener', 'conditioner'] },

  // ── Hair Care (4) ───────────────────────────────────────────────
  { id: 'shampoo', name: 'Shampoo', category: 'Hair Care', unit: 'bottle', aliases: ['shampoo', 'clinic plus', 'sunsilk', 'dove shampoo', 'sachet'] },
  { id: 'hair-color', name: 'Hair Color', category: 'Hair Care', unit: 'packet', aliases: ['hair color', 'hair colour', 'godrej expert', 'garnier', 'dye', 'mehendi'] },
  { id: 'parachute-oil', name: 'Parachute Oil', category: 'Hair Care', unit: 'bottle', aliases: ['parachute oil', 'parachute', 'coconut oil', 'nariyal tel', 'hair oil'] },
  { id: 'bajaj-oil', name: 'Bajaj Oil', category: 'Hair Care', unit: 'bottle', aliases: ['bajaj oil', 'bajaj almond', 'almond drops', 'hair oil'] },

  // ── Oral Care (Toothpaste) (4) ──────────────────────────────────
  { id: 'colgate', name: 'Colgate Toothpaste', category: 'Oral Care (Toothpaste)', unit: 'tube', aliases: ['colgate', 'toothpaste', 'paste', 'manjan'] },
  { id: 'closeup', name: 'Closeup Toothpaste', category: 'Oral Care (Toothpaste)', unit: 'tube', aliases: ['closeup', 'close up', 'toothpaste', 'paste'] },
  { id: 'meswak', name: 'Meswak Toothpaste', category: 'Oral Care (Toothpaste)', unit: 'tube', aliases: ['meswak', 'miswak', 'dabur meswak', 'toothpaste', 'paste'] },
  { id: 'cibaca', name: 'Cibaca Toothpaste', category: 'Oral Care (Toothpaste)', unit: 'tube', aliases: ['cibaca', 'toothpaste', 'paste'] },

  // ── Cleaning & Household (3) ────────────────────────────────────
  { id: 'harpic', name: 'Harpic', category: 'Cleaning & Household', unit: 'bottle', aliases: ['harpic', 'toilet cleaner', 'bathroom cleaner'] },
  { id: 'phenyl', name: 'Phenyl', category: 'Cleaning & Household', unit: 'bottle', aliases: ['phenyl', 'finyle', 'floor cleaner'] },
  { id: 'matches', name: 'Matches (Matchbox)', category: 'Cleaning & Household', unit: 'box', aliases: ['matches', 'matchbox', 'maachis', 'machis', 'kadi peti'] },
];

export function searchKiranaItems(query: string, category?: KiranaCategory | 'All'): KiranaItem[] {
  const q = query.trim().toLowerCase();
  return KIRANA_ITEMS.filter((item) => {
    if (category && category !== 'All' && item.category !== category) {
      return false;
    }
    if (!q) return true;
    if (item.name.toLowerCase().includes(q)) return true;
    if (item.category.toLowerCase().includes(q)) return true;
    if (item.aliases?.some((a) => a.toLowerCase().includes(q))) return true;
    return false;
  });
}
