// A made-up hospital for the demo. x and z are metres, floor 0 is the ground floor.
// Block A (z = 0) and Block B (z = 50) are joined by an open courtyard (short, cold)
// and by a covered corridor on the east side (longer, warm).

const junction = (id, floor, x, z) =>
  ({ id, name: 'this spot', hi: 'इस जगह', floor, x, z, kind: 'junction', aliases: [] })

const place = (id, name, hi, floor, x, z, kind, aliases) =>
  ({ id, name, hi, floor, x, z, kind, aliases })

const places = [
  // Ground floor, outside
  place('main-gate', 'Main Gate', 'मुख्य द्वार', 0, 0, -30, 'gate', ['gate', 'exit', 'bahar', 'गेट', 'बाहर']),
  place('rain-basera', 'Rain Basera (Night Shelter)', 'रैन बसेरा', 0, -50, -30, 'warmth',
    ['rain basera', 'night shelter', 'shelter', 'sone ki jagah', 'raat rukna', 'सोने की जगह', 'रात रुकना']),

  // Ground floor, Block A
  place('reception', 'Reception', 'पंजीकरण काउंटर', 0, 0, -10, 'service',
    ['registration', 'parchi', 'enquiry', 'पर्ची', 'रिसेप्शन']),
  place('emergency', 'Emergency', 'आपातकालीन', 0, -30, -10, 'emergency',
    ['casualty', 'accident', 'trauma', 'इमरजेंसी', 'एक्सीडेंट']),
  place('blanket-counter', 'Blanket Counter', 'कंबल काउंटर', 0, -15, 0, 'warmth',
    ['blanket', 'kambal', 'thand', 'thand lag rahi', 'कंबल', 'कम्बल', 'ठंड']),
  place('hot-water', 'Hot Water and Tea', 'गरम पानी और चाय', 0, 15, 0, 'warmth',
    ['hot water', 'garam paani', 'garam pani', 'chai', 'tea', 'गरम पानी', 'चाय']),
  place('warm-hall', 'Heated Waiting Hall', 'गरम प्रतीक्षालय', 0, -30, 10, 'warmth',
    ['heater', 'waiting', 'waiting room', 'baithne ki jagah', 'हीटर', 'बैठने की जगह']),
  place('g05', 'G05 Eye OPD', 'G05 नेत्र ओपीडी', 0, 30, 10, 'clinic', ['eye', 'aankh', 'आंख', 'आँख']),
  place('g07', 'G07 Orthopaedics OPD', 'G07 हड्डी ओपीडी', 0, 30, 25, 'clinic',
    ['ortho', 'haddi', 'bone', 'fracture', 'plaster', 'हड्डी', 'प्लास्टर']),
  junction('a-hall', 0, 0, 0),
  junction('a-west', 0, -30, 0),
  junction('a-east', 0, 30, 0),
  junction('a-lift-0', 0, -5, 0),
  junction('a-stairs-0', 0, 5, 0),

  // Ground floor, Block B
  place('pharmacy', 'Pharmacy', 'दवाखाना', 0, 15, 50, 'service',
    ['medicine', 'medical store', 'dawai', 'dawa', 'दवाई', 'दवा']),
  place('xray', 'X-Ray and CT', 'एक्स-रे और सीटी', 0, -30, 50, 'clinic',
    ['x ray', 'xray', 'ct scan', 'scan', 'एक्स रे', 'एक्सरे']),
  junction('b-hall', 0, 0, 50),
  junction('b-east', 0, 30, 50),
  junction('b-lift-0', 0, -5, 50),
  junction('b-stairs-0', 0, 5, 50),

  // First floor
  place('icu', 'ICU', 'आईसीयू', 1, 30, 0, 'clinic', ['intensive care', 'आईसीयू']),
  place('medicine-ward', 'General Medicine Ward', 'सामान्य वार्ड', 1, -30, 0, 'clinic',
    ['general ward', 'bukhar', 'fever', 'बुखार']),
  place('blood-bank', 'Blood Bank', 'ब्लड बैंक', 1, 30, 50, 'service',
    ['blood', 'khoon', 'khoon chahiye', 'खून', 'रक्त']),
  place('lab', 'Pathology Lab', 'जांच लैब', 1, -30, 50, 'service',
    ['test', 'report', 'jaanch', 'blood test', 'khoon ki jaanch', 'जांच', 'खून की जांच', 'रिपोर्ट']),
  junction('a-hall-1', 1, 0, 0),
  junction('a-lift-1', 1, -5, 0),
  junction('a-stairs-1', 1, 5, 0),
  junction('b-hall-1', 1, 0, 50),
  junction('b-lift-1', 1, -5, 50),
  junction('b-stairs-1', 1, 5, 50),

  // Second floor
  place('chest-ward', 'Chest and Breathing Ward', 'छाती और सांस वार्ड', 2, 30, 0, 'clinic',
    ['chest', 'saans', 'breathing', 'asthma', 'khansi', 'cough', 'सांस', 'खांसी', 'दमा']),
  place('maternity', 'Maternity Ward', 'प्रसूति वार्ड', 2, -30, 0, 'clinic',
    ['delivery', 'baby', 'pregnancy', 'डिलीवरी', 'प्रसूति']),
  junction('a-hall-2', 2, 0, 0),
  junction('a-lift-2', 2, -5, 0),
  junction('a-stairs-2', 2, 5, 0),
]

const link = (type) => ([a, b]) => ({ a, b, type })

const links = [
  ...[
    ['main-gate', 'reception'],
    ['main-gate', 'emergency'],
    ['main-gate', 'rain-basera'],
    ['a-hall', 'b-hall'],
  ].map(link('outdoor')),
  ...[
    ['reception', 'a-hall'],
    ['a-lift-0', 'blanket-counter'],
    ['blanket-counter', 'a-west'],
    ['a-west', 'emergency'],
    ['a-west', 'warm-hall'],
    ['a-stairs-0', 'hot-water'],
    ['hot-water', 'a-east'],
    ['a-east', 'g05'],
    ['g05', 'g07'],
    ['g07', 'b-east'],
    ['b-east', 'pharmacy'],
    ['pharmacy', 'b-stairs-0'],
    ['b-lift-0', 'xray'],
    ['a-hall', 'a-lift-0'],
    ['a-hall', 'a-stairs-0'],
    ['b-hall', 'b-lift-0'],
    ['b-hall', 'b-stairs-0'],
    ['a-lift-1', 'a-hall-1'],
    ['a-stairs-1', 'a-hall-1'],
    ['a-stairs-1', 'icu'],
    ['a-lift-1', 'medicine-ward'],
    ['b-lift-1', 'b-hall-1'],
    ['b-stairs-1', 'b-hall-1'],
    ['b-stairs-1', 'blood-bank'],
    ['b-lift-1', 'lab'],
    ['a-lift-2', 'a-hall-2'],
    ['a-stairs-2', 'a-hall-2'],
    ['a-stairs-2', 'chest-ward'],
    ['a-lift-2', 'maternity'],
  ].map(link('corridor')),
  ...[
    ['a-stairs-0', 'a-stairs-1'],
    ['a-stairs-1', 'a-stairs-2'],
    ['b-stairs-0', 'b-stairs-1'],
  ].map(link('stairs')),
  ...[
    ['a-lift-0', 'a-lift-1'],
    ['a-lift-1', 'a-lift-2'],
    ['b-lift-0', 'b-lift-1'],
  ].map(link('lift')),
]

export const BUILDING = { places, links }
