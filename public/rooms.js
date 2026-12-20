// What is where in the made-up demo hospital. Change this file to describe a real one: the map,
// the routes, the search and the 3D view are all worked out from it.
//
// Every block floor has a corridor from west to east with rooms on both sides, in slots of 5 m.
// `big` are places people ask for by name: [id, side, x of the door, slots to the east of it,
// kind, furniture, English, Hindi, other words for it]. `rooms` fill all slots that are left.

const FILLERS = {
  doctor: { name: 'Doctor', hi: 'डॉक्टर कक्ष', furniture: 'desks' },
  check: { name: 'Check-up Room', hi: 'जांच कक्ष', furniture: 'beds' },
  ward: { name: 'Ward', hi: 'वार्ड', furniture: 'beds' },
  nurse: { name: 'Nursing Station', hi: 'नर्सिंग स्टेशन', furniture: 'counter' },
  wait: { name: 'Waiting Room', hi: 'प्रतीक्षा कक्ष', furniture: 'seats' },
  office: { name: 'Office', hi: 'कार्यालय', furniture: 'desks' },
}
const OPD = ['doctor', 'doctor', 'check', 'doctor', 'wait']
const WARD = ['ward', 'ward', 'doctor', 'ward', 'nurse']
const TESTS = ['check', 'office', 'check', 'doctor', 'wait']

const department = (name, hi, fill, big) => ({ name, hi, fill: fill.map((key) => FILLERS[key]), big })

/** DEPARTMENTS[block][floor] */
export const DEPARTMENTS = {
  A: [
    department('General OPD', 'सामान्य ओपीडी', OPD, [
      ['emergency', 'S', -25, 3, 'emergency', 'beds', 'Emergency', 'आपातकालीन',
        ['casualty', 'sar phat gaya', 'kat gaya', 'accident', 'bleeding', 'khoon beh raha', 'khoon nikal raha', 'zeher', 'jahar', 'poison', 'saanp', 'snake bite', 'kutta', 'dog bite', 'current laga', 'seizure', 'ज़हर', 'सांप', 'कुत्ता', 'खून बह रहा', 'trauma', 'heart attack', 'chest pain', 'seene mein dard', 'behosh', 'unconscious',
          'सीने में दर्द', 'बेहोश', 'chot', 'ambulance', 'इमरजेंसी', 'एक्सीडेंट', 'चोट', 'एम्बुलेंस']],
      ['reception', 'S', -5, 1, 'service', 'counter', 'Reception', 'पंजीकरण काउंटर',
        ['registration', 'parchi', 'token', 'appointment', 'help desk', 'enquiry', 'पर्ची', 'रिसेप्शन']],
      ['blanket-counter', 'S', 5, 1, 'warmth', 'counter', 'Blanket Counter', 'कंबल काउंटर',
        ['blanket', 'kambal', 'razai', 'रजाई', 'thand', 'thand lag rahi', 'कंबल', 'कम्बल', 'ठंड']],
      ['hot-water', 'S', 10, 2, 'warmth', 'counter', 'Hot Water and Tea', 'गरम पानी और चाय',
        ['hot water', 'garam paani', 'garam pani', 'chai', 'tea', 'गरम पानी', 'चाय']],
      ['ortho-opd', 'S', 30, 3, 'clinic', 'seats', 'Orthopaedics OPD', 'हड्डी ओपीडी',
        ['ortho', 'haddi', 'ghutna', 'ghutne', 'knee pain', 'kamar dard', 'back pain', 'घुटना', 'घुटने', 'कमर', 'bone', 'fracture', 'plaster', 'हड्डी', 'प्लास्टर']],
      ['warm-hall', 'N', -25, 3, 'warmth', 'heated', 'Heated Waiting Hall', 'गरम प्रतीक्षालय',
        ['heater', 'waiting', 'baithne ki jagah', 'हीटर', 'बैठने की जगह']],
      ['eye-opd', 'N', 10, 3, 'clinic', 'seats', 'Eye OPD', 'नेत्र ओपीडी',
        ['eye', 'aankh', 'आंख', 'motiyabind', 'cataract', 'आंखों', 'nazar', 'chashma', 'चश्मा']],
      ['general-opd', 'N', 40, 3, 'clinic', 'seats', 'General OPD', 'सामान्य ओपीडी',
        ['doctor', 'opd', 'check up', 'bukhar', 'fever', 'dard', 'pet dard', 'sir dard', 'pain', 'headache',
          'sardi', 'zukam', 'ulti', 'vomiting', 'chakkar', 'kamzori', 'डॉक्टर', 'बुखार', 'दर्द', 'पेट दर्द',
          'सिर दर्द', 'जुकाम', 'उल्टी', 'चक्कर']],
    ]),
    department('Medicine OPD', 'मेडिसिन ओपीडी', OPD, [
      ['ent-opd', 'S', -25, 2, 'clinic', 'seats', 'Ear, Nose and Throat OPD', 'नाक कान गला ओपीडी',
        ['ent', 'kaan', 'naak', 'gala', 'ear', 'throat', 'कान', 'नाक', 'गला']],
      ['skin-opd', 'S', 10, 2, 'clinic', 'seats', 'Skin OPD', 'त्वचा ओपीडी',
        ['skin', 'khujli', 'chamdi', 'त्वचा', 'खुजली', 'चमड़ी']],
      ['dental-opd', 'N', -25, 3, 'clinic', 'seats', 'Dental OPD', 'दंत ओपीडी',
        ['dentist', 'teeth', 'tooth pain', 'daant', 'दांत', 'दाँत']],
      ['women-opd', 'N', 10, 3, 'clinic', 'seats', 'Women and Pregnancy OPD', 'महिला ओपीडी',
        ['gynae', 'mahila', 'lady doctor', 'gynecologist', 'pregnant', 'stri rog', 'ladies', 'ladies doctor', 'garbhvati', 'गर्भवती', 'महिला']],
      ['medicine-opd', 'N', 40, 3, 'clinic', 'seats', 'Medicine OPD', 'मेडिसिन ओपीडी',
        ['sugar', 'diabetes', 'bp', 'blood pressure', 'thyroid', 'शुगर', 'बीपी']],
    ]),
    department('Medicine', 'मेडिसिन', WARD, [
      ['medicine-ward', 'S', -25, 3, 'clinic', 'beds', 'General Medicine Ward', 'सामान्य वार्ड',
        ['general ward', 'bharti', 'admit', 'भर्ती']],
      ['icu', 'N', 10, 3, 'clinic', 'beds', 'ICU', 'आईसीयू', ['intensive care', 'i c u']],
      ['chest-ward', 'S', 35, 3, 'clinic', 'beds', 'Chest and Breathing Ward', 'छाती और सांस वार्ड',
        ['chest', 'pft', 'saans', 'tb', 'dama', 'breathing', 'asthma', 'khansi', 'cough', 'सांस', 'खांसी', 'दमा']],
    ]),
    department('Mother Care', 'मातृ देखभाल', WARD, [
      ['maternity', 'S', -25, 3, 'clinic', 'beds', 'Maternity Ward', 'प्रसूति वार्ड',
        ['baby', 'pregnancy', 'prasuti', 'प्रसूति']],
      ['labour-room', 'N', 10, 3, 'clinic', 'beds', 'Labour Room', 'प्रसव कक्ष',
        ['delivery', 'labour', 'डिलीवरी', 'प्रसव']],
      ['newborn-unit', 'S', 35, 2, 'clinic', 'beds', 'Newborn Care Unit', 'नवजात शिशु इकाई',
        ['nicu', 'navjaat', 'newborn', 'नवजात']],
    ]),
  ],
  B: [
    department('Radiology', 'रेडियोलॉजी', TESTS, [
      ['xray', 'S', -30, 3, 'clinic', 'scanner', 'X-Ray and CT', 'एक्स-रे और सीटी',
        ['x ray', 'ncct', 'hrct', 'ct scan', 'eksre', 'scan', 'एक्स रे', 'एक्सरे']],
      ['pharmacy', 'S', 10, 3, 'service', 'counter', 'Pharmacy', 'दवाई काउंटर',
        ['medicine', 'medical store', 'dawai', 'dawa', 'दवाई', 'दवा', 'दवाखाना', 'फार्मेसी']],
      ['mri', 'N', -25, 3, 'clinic', 'scanner', 'MRI', 'एमआरआई', ['m r i', 'mri scan']],
      ['ultrasound', 'N', 10, 2, 'clinic', 'beds', 'Ultrasound', 'अल्ट्रासाउंड',
        ['usg', 'sonography', 'sonografi', 'सोनोग्राफी']],
    ]),
    department('Laboratory', 'प्रयोगशाला', TESTS, [
      ['lab', 'S', -30, 3, 'service', 'counter', 'Pathology Lab', 'जांच लैब',
        ['lab', 'laboratory', 'cbc', 'lft', 'kft', 'rft', 'hba1c', 'lipid profile', 'urine test', 'लैब', 'test', 'report', 'jaanch', 'blood test', 'khoon ki jaanch', 'जांच', 'खून की जांच', 'रिपोर्ट']],
      ['blood-bank', 'S', 45, 2, 'service', 'counter', 'Blood Bank', 'ब्लड बैंक',
        ['blood', 'khoon', 'khoon chahiye', 'खून', 'रक्त']],
      ['ecg', 'N', 10, 2, 'clinic', 'beds', 'ECG', 'ईसीजी', ['e c g', 'ekg']],
    ]),
    department('Heart Care', 'हृदय रोग', WARD, [
      ['heart-opd', 'S', -25, 3, 'clinic', 'seats', 'Heart OPD', 'हृदय ओपीडी',
        ['2d echo', 'tmt', 'cardiology', 'dil', 'cardiologist', 'heart doctor', 'heart', 'दिल', 'हृदय']],
      ['ccu', 'N', 10, 3, 'clinic', 'beds', 'Heart Intensive Care (CCU)', 'हृदय गहन इकाई (सीसीयू)',
        ['ccu', 'cardiac', 'सीसीयू']],
    ]),
    department('Surgery', 'सर्जरी', WARD, [
      ['operation-theatre', 'N', -25, 3, 'clinic', 'beds', 'Operation Theatre', 'ऑपरेशन थिएटर',
        ['ot', 'operation', 'ऑपरेशन']],
      ['surgery-ward', 'S', -25, 3, 'clinic', 'beds', 'Surgery Ward', 'सर्जरी वार्ड', ['surgery', 'सर्जरी']],
      ['burn-ward', 'S', 35, 2, 'clinic', 'beds', 'Burn Ward', 'बर्न वार्ड',
        ['burn', 'jal gaya', 'जलना', 'जल गया']],
    ]),
  ],
  C: [
    department('Administration', 'प्रशासन', ['office', 'office', 'wait', 'office', 'nurse'], [
      ['billing', 'S', -10, 2, 'service', 'counter', 'Billing Counter', 'बिल काउंटर',
        ['bill', 'payment', 'fees', 'paisa', 'cash', 'बिल', 'पैसा']],
      ['ayushman', 'S', 10, 2, 'service', 'counter', 'Ayushman Card Desk', 'आयुष्मान कार्ड डेस्क',
        ['ayushman', 'insurance', 'yojana', 'आयुष्मान', 'बीमा', 'योजना']],
      ['canteen', 'N', -25, 4, 'service', 'seats', 'Canteen', 'कैंटीन', ['khana', 'food', 'nashta', 'bhook', 'भूख', 'खाना', 'भोजन']],
      ['vaccination', 'N', 10, 2, 'clinic', 'seats', 'Vaccination Room', 'टीकाकरण कक्ष',
        ['vaccine', 'tika', 'teeka', 'injection', 'टीका', 'सुई']],
      ['records', 'S', 45, 2, 'service', 'desks', 'Records and Certificates', 'रिकॉर्ड और प्रमाण पत्र',
        ['certificate', 'discharge', 'birth certificate', 'प्रमाण पत्र', 'डिस्चार्ज']],
    ]),
    department('Cancer Care', 'कैंसर रोग', OPD, [
      ['cancer-opd', 'S', -25, 3, 'clinic', 'seats', 'Cancer OPD', 'कैंसर ओपीडी', ['cancer', 'oncology', 'chemo', 'kemo', 'chemotherapy', 'कैंसर']],
      ['dialysis', 'N', 10, 3, 'clinic', 'beds', 'Dialysis', 'डायलिसिस',
        ['kidney', 'gurda', 'किडनी', 'गुर्दा']],
    ]),
    department('Nerve Care', 'तंत्रिका रोग', WARD, [
      ['neuro-ward', 'S', -25, 3, 'clinic', 'beds', 'Brain and Nerve Ward', 'न्यूरो वार्ड',
        ['neuro', 'dimaag', 'mirgi', 'epilepsy', 'lakwa', 'stroke', 'paralysis', 'दिमाग', 'लकवा']],
      ['physiotherapy', 'N', 10, 3, 'clinic', 'beds', 'Physiotherapy', 'फिजियोथेरेपी',
        ['physio', 'exercise', 'kasrat', 'कसरत']],
      ['mental-health', 'S', 35, 2, 'clinic', 'seats', 'Mental Health OPD', 'मानसिक स्वास्थ्य ओपीडी',
        ['counselling', 'mansik', 'psychiatrist', 'depression', 'udaas', 'psychiatry', 'मानसिक']],
    ]),
    department('Child Care', 'बाल रोग', WARD, [
      ['child-ward', 'S', -25, 3, 'clinic', 'beds', 'Child Ward', 'बाल वार्ड',
        ['child', 'bachcha', 'child doctor', 'pediatric', 'bachchon', 'bal rog', 'बच्चों', 'bacha', 'kids', 'बच्चा', 'बच्चे', 'बाल']],
      ['superintendent', 'N', 10, 2, 'service', 'desks', 'Superintendent Office', 'अधीक्षक कार्यालय',
        ['complaint', 'shikayat', 'शिकायत']],
    ]),
  ],
}

/** On every floor of every block, at both ends of the corridor. */
export const TOILET = {
  name: 'Toilet', hi: 'शौचालय', furniture: 'toilet',
  aliases: ['washroom', 'bathroom', 'sauchalay', 'shauchalay', 'tatti', 'susu', 'ladies toilet', 'latrine', 'urinal', 'peshab', 'टॉयलेट', 'बाथरूम', 'पेशाब'],
}

/** Outside the buildings. */
export const OUTSIDE = [
  ['main-gate', 'gate', 0, -30, 'Main Gate', 'मुख्य द्वार', ['gate', 'exit', 'bahar', 'गेट', 'बाहर']],
  ['rain-basera', 'warmth', -50, -30, 'Rain Basera (Night Shelter)', 'रैन बसेरा',
    ['rain basera', 'night shelter', 'shelter', 'sone ki jagah', 'raat rukna', 'सोने की जगह', 'रात रुकना']],
]
