type Param = {
	name: string;
	unit?: string;
	kind: 'numeric' | 'option' | 'text';
	refLow?: number;
	refHigh?: number;
	refText?: string;
	options?: string[];
	normal?: string;
};

const n = (name: string, unit: string, refLow?: number, refHigh?: number, refText?: string): Param => ({
	name,
	unit,
	kind: 'numeric',
	refLow,
	refHigh,
	refText
});
const o = (name: string, options: string[], normal: string): Param => ({ name, kind: 'option', options, normal });
const t = (name: string, refText?: string): Param => ({ name, kind: 'text', refText });

const POSNEG = ['Negative', 'Positive'];
const REACTIVE = ['Non-Reactive', 'Reactive'];

export type SeedTest = {
	code: string;
	name: string;
	category: string;
	department: string;
	sampleType: string;
	container?: string;
	price: number;
	turnaroundHours: number;
	description?: string;
	preparation?: string;
	reportStyle: 'parameters' | 'narrative';
	parameters: Param[];
};

export const CATALOG: SeedTest[] = [
	// Haematology
	{
		code: 'FBC', name: 'Full Blood Count', category: 'Haematology', department: 'Haematology',
		sampleType: 'Whole Blood (EDTA)', container: 'Purple top', price: 6500, turnaroundHours: 6, reportStyle: 'parameters',
		description: 'Complete blood picture including haemoglobin, white cell differential and platelets.',
		parameters: [
			n('Haemoglobin', 'g/dL', 12, 17), n('PCV / Haematocrit', '%', 36, 50), n('RBC', '×10¹²/L', 4.2, 5.9),
			n('MCV', 'fL', 80, 100), n('MCH', 'pg', 27, 33), n('MCHC', 'g/dL', 32, 36),
			n('WBC (Total)', '×10⁹/L', 4, 11), n('Neutrophils', '%', 40, 75), n('Lymphocytes', '%', 20, 45),
			n('Monocytes', '%', 2, 10), n('Eosinophils', '%', 1, 6), n('Basophils', '%', 0, 1), n('Platelets', '×10⁹/L', 150, 450)
		]
	},
	{
		code: 'PCV', name: 'Packed Cell Volume', category: 'Haematology', department: 'Haematology',
		sampleType: 'Whole Blood (EDTA)', price: 2000, turnaroundHours: 2, reportStyle: 'parameters',
		parameters: [n('PCV', '%', 36, 50)]
	},
	{
		code: 'ESR', name: 'Erythrocyte Sedimentation Rate', category: 'Haematology', department: 'Haematology',
		sampleType: 'Plasma (Citrate)', price: 2500, turnaroundHours: 3, reportStyle: 'parameters',
		parameters: [n('ESR (Westergren)', 'mm/hr', 0, 20)]
	},
	{
		code: 'BGRP', name: 'Blood Group & Rhesus', category: 'Haematology', department: 'Haematology',
		sampleType: 'Whole Blood (EDTA)', price: 2500, turnaroundHours: 2, reportStyle: 'parameters',
		parameters: [o('ABO Group', ['A', 'B', 'AB', 'O'], ''), o('Rhesus (D)', ['Positive', 'Negative'], '')]
	},
	{
		code: 'GENO', name: 'Haemoglobin Genotype', category: 'Haematology', department: 'Haematology',
		sampleType: 'Whole Blood (EDTA)', price: 3500, turnaroundHours: 6, reportStyle: 'parameters',
		description: 'Haemoglobin electrophoresis (cellulose acetate, alkaline pH).',
		parameters: [o('Genotype', ['AA', 'AS', 'AC', 'SS', 'SC', 'CC'], 'AA')]
	},
	{
		code: 'CLOT', name: 'Clotting Profile (PT/INR, APTT)', category: 'Haematology', department: 'Haematology',
		sampleType: 'Plasma (Citrate)', container: 'Blue top', price: 15000, turnaroundHours: 8, reportStyle: 'parameters',
		parameters: [n('Prothrombin Time', 'sec', 11, 13.5), n('INR', '', 0.8, 1.2), n('APTT', 'sec', 25, 35)]
	},
	// Parasitology
	{
		code: 'MP', name: 'Malaria Parasite (Thick & Thin Film)', category: 'Parasitology', department: 'Parasitology',
		sampleType: 'Whole Blood (EDTA)', price: 2500, turnaroundHours: 2, reportStyle: 'parameters',
		parameters: [
			o('Malaria Parasite', ['Not Seen', 'Seen (+)', 'Seen (++)', 'Seen (+++)'], 'Not Seen'),
			t('Species', 'Plasmodium falciparum / others')
		]
	},
	{
		code: 'MRDT', name: 'Malaria Rapid Diagnostic Test', category: 'Parasitology', department: 'Parasitology',
		sampleType: 'Whole Blood (EDTA)', price: 2000, turnaroundHours: 1, reportStyle: 'parameters',
		parameters: [o('P. falciparum HRP-2 Antigen', POSNEG, 'Negative')]
	},
	{
		code: 'STOOL', name: 'Stool Microscopy / Culture / Sensitivity', category: 'Microbiology', department: 'Microbiology',
		sampleType: 'Stool', price: 9000, turnaroundHours: 72, reportStyle: 'parameters',
		parameters: [t('Macroscopy'), t('Microscopy (Ova / Cysts)'), t('Culture'), t('Sensitivity')]
	},
	// Microbiology
	{
		code: 'UMCS', name: 'Urine Microscopy / Culture / Sensitivity', category: 'Microbiology', department: 'Microbiology',
		sampleType: 'Urine', container: 'Sterile universal', price: 9000, turnaroundHours: 72, reportStyle: 'parameters',
		preparation: 'Early-morning mid-stream urine in a sterile container.',
		parameters: [t('Appearance'), t('Pus cells / HPF'), t('RBC / HPF'), t('Culture'), t('Organism isolated'), t('Sensitivity')]
	},
	{
		code: 'HVS', name: 'High Vaginal Swab M/C/S', category: 'Microbiology', department: 'Microbiology',
		sampleType: 'High Vaginal Swab', price: 9500, turnaroundHours: 72, reportStyle: 'parameters',
		parameters: [t('Wet Prep'), t('Gram Stain'), t('Culture'), t('Sensitivity')]
	},
	{
		code: 'BCULT', name: 'Blood Culture & Sensitivity', category: 'Microbiology', department: 'Microbiology',
		sampleType: 'Whole Blood (EDTA)', price: 18000, turnaroundHours: 120, reportStyle: 'parameters',
		parameters: [t('Culture (5 days)'), t('Organism isolated'), t('Sensitivity')]
	},
	{
		code: 'SEMEN', name: 'Seminal Fluid Analysis (M/C/S)', category: 'Hormones & Fertility', department: 'Microbiology',
		sampleType: 'Semen', price: 12000, turnaroundHours: 24, reportStyle: 'parameters',
		preparation: '3–5 days of sexual abstinence. Deliver sample within 1 hour of collection.',
		parameters: [
			n('Volume', 'mL', 1.5, 6), n('Sperm Concentration', 'million/mL', 15, 200), n('Total Motility', '%', 40, 100),
			n('Progressive Motility', '%', 32, 100), n('Normal Morphology', '%', 4, 100), t('Culture')
		]
	},
	// Serology
	{
		code: 'WIDAL', name: 'Widal Test (Salmonella Agglutination)', category: 'Serology', department: 'Serology & Immunology',
		sampleType: 'Serum', price: 3000, turnaroundHours: 3, reportStyle: 'parameters',
		parameters: [
			t('S. Typhi O', '< 1:80'), t('S. Typhi H', '< 1:80'), t('S. Paratyphi AO', '< 1:80'), t('S. Paratyphi BO', '< 1:80')
		]
	},
	{
		code: 'HBSAG', name: 'Hepatitis B Surface Antigen', category: 'Serology', department: 'Serology & Immunology',
		sampleType: 'Serum', price: 3500, turnaroundHours: 2, reportStyle: 'parameters',
		parameters: [o('HBsAg', REACTIVE, 'Non-Reactive')]
	},
	{
		code: 'HCV', name: 'Hepatitis C Antibody', category: 'Serology', department: 'Serology & Immunology',
		sampleType: 'Serum', price: 4000, turnaroundHours: 2, reportStyle: 'parameters',
		parameters: [o('Anti-HCV', REACTIVE, 'Non-Reactive')]
	},
	{
		code: 'RVS', name: 'Retroviral Screening (HIV 1 & 2)', category: 'Serology', department: 'Serology & Immunology',
		sampleType: 'Serum', price: 4000, turnaroundHours: 2, reportStyle: 'parameters',
		description: 'Confidential test. Pre- and post-test counselling provided.',
		parameters: [o('HIV 1 & 2 Antibodies', REACTIVE, 'Non-Reactive')]
	},
	{
		code: 'VDRL', name: 'VDRL (Syphilis Screening)', category: 'Serology', department: 'Serology & Immunology',
		sampleType: 'Serum', price: 3500, turnaroundHours: 3, reportStyle: 'parameters',
		parameters: [o('VDRL', REACTIVE, 'Non-Reactive')]
	},
	{
		code: 'HPYL', name: 'H. pylori Antibody', category: 'Serology', department: 'Serology & Immunology',
		sampleType: 'Serum', price: 5000, turnaroundHours: 3, reportStyle: 'parameters',
		parameters: [o('H. pylori IgG', POSNEG, 'Negative')]
	},
	{
		code: 'CRP', name: 'C-Reactive Protein (Quantitative)', category: 'Serology', department: 'Serology & Immunology',
		sampleType: 'Serum', price: 7500, turnaroundHours: 6, reportStyle: 'parameters',
		parameters: [n('CRP', 'mg/L', 0, 6)]
	},
	{
		code: 'PT', name: 'Pregnancy Test (Urine hCG)', category: 'Hormones & Fertility', department: 'Serology & Immunology',
		sampleType: 'Urine', price: 2000, turnaroundHours: 1, reportStyle: 'parameters',
		parameters: [o('Urine β-hCG', POSNEG, 'Negative')]
	},
	{
		code: 'HCAG', name: 'Chlamydia Antigen', category: 'Serology', department: 'Serology & Immunology',
		sampleType: 'Swab', price: 6000, turnaroundHours: 3, reportStyle: 'parameters',
		parameters: [o('Chlamydia trachomatis Ag', POSNEG, 'Negative')]
	},
	// Clinical chemistry
	{
		code: 'FBS', name: 'Fasting Blood Sugar', category: 'Clinical Chemistry', department: 'Clinical Chemistry',
		sampleType: 'Plasma (Fluoride)', container: 'Grey top', price: 2000, turnaroundHours: 2, reportStyle: 'parameters',
		preparation: 'Fast for 8–12 hours (water allowed).',
		parameters: [n('Fasting Plasma Glucose', 'mmol/L', 3.9, 5.6)]
	},
	{
		code: 'RBS', name: 'Random Blood Sugar', category: 'Clinical Chemistry', department: 'Clinical Chemistry',
		sampleType: 'Plasma (Fluoride)', price: 2000, turnaroundHours: 2, reportStyle: 'parameters',
		parameters: [n('Random Plasma Glucose', 'mmol/L', 3.9, 7.8)]
	},
	{
		code: 'HBA1C', name: 'Glycated Haemoglobin (HbA1c)', category: 'Clinical Chemistry', department: 'Clinical Chemistry',
		sampleType: 'Whole Blood (EDTA)', price: 12000, turnaroundHours: 24, reportStyle: 'parameters',
		parameters: [n('HbA1c', '%', 4, 5.6, 'Normal < 5.7 · Prediabetes 5.7–6.4 · Diabetes ≥ 6.5')]
	},
	{
		code: 'LIPID', name: 'Lipid Profile', category: 'Clinical Chemistry', department: 'Clinical Chemistry',
		sampleType: 'Serum', price: 12000, turnaroundHours: 24, reportStyle: 'parameters',
		preparation: 'Fast for 10–12 hours.',
		parameters: [
			n('Total Cholesterol', 'mmol/L', 0, 5.2), n('Triglycerides', 'mmol/L', 0, 1.7),
			n('HDL Cholesterol', 'mmol/L', 1.0, 3), n('LDL Cholesterol', 'mmol/L', 0, 3.4)
		]
	},
	{
		code: 'EUCR', name: 'Electrolytes, Urea & Creatinine', category: 'Clinical Chemistry', department: 'Clinical Chemistry',
		sampleType: 'Serum', price: 12000, turnaroundHours: 12, reportStyle: 'parameters',
		parameters: [
			n('Sodium', 'mmol/L', 135, 145), n('Potassium', 'mmol/L', 3.5, 5.1), n('Chloride', 'mmol/L', 98, 107),
			n('Bicarbonate', 'mmol/L', 22, 29), n('Urea', 'mmol/L', 2.5, 7.1), n('Creatinine', 'µmol/L', 53, 115)
		]
	},
	{
		code: 'LFT', name: 'Liver Function Test', category: 'Clinical Chemistry', department: 'Clinical Chemistry',
		sampleType: 'Serum', price: 13000, turnaroundHours: 12, reportStyle: 'parameters',
		parameters: [
			n('Total Bilirubin', 'µmol/L', 3, 21), n('Direct Bilirubin', 'µmol/L', 0, 5), n('ALT', 'U/L', 7, 56),
			n('AST', 'U/L', 10, 40), n('ALP', 'U/L', 44, 147), n('Total Protein', 'g/L', 60, 83), n('Albumin', 'g/L', 35, 50)
		]
	},
	{
		code: 'UA', name: 'Uric Acid', category: 'Clinical Chemistry', department: 'Clinical Chemistry',
		sampleType: 'Serum', price: 4000, turnaroundHours: 6, reportStyle: 'parameters',
		parameters: [n('Uric Acid', 'µmol/L', 150, 420)]
	},
	{
		code: 'PSA', name: 'Prostate Specific Antigen (Total)', category: 'Clinical Chemistry', department: 'Endocrinology',
		sampleType: 'Serum', price: 12000, turnaroundHours: 24, reportStyle: 'parameters',
		parameters: [n('Total PSA', 'ng/mL', 0, 4)]
	},
	// Urinalysis
	{
		code: 'URINE', name: 'Urinalysis (Dipstick)', category: 'Urinalysis', department: 'Clinical Chemistry',
		sampleType: 'Urine', price: 2000, turnaroundHours: 1, reportStyle: 'parameters',
		parameters: [
			o('Glucose', ['Negative', 'Trace', '+', '++', '+++'], 'Negative'),
			o('Protein', ['Negative', 'Trace', '+', '++', '+++'], 'Negative'),
			o('Ketones', ['Negative', 'Trace', '+', '++'], 'Negative'),
			o('Blood', ['Negative', 'Trace', '+', '++', '+++'], 'Negative'),
			o('Nitrite', POSNEG, 'Negative'), o('Leucocytes', ['Negative', 'Trace', '+', '++'], 'Negative'),
			n('pH', '', 4.5, 8), n('Specific Gravity', '', 1.005, 1.03)
		]
	},
	// Hormones
	{
		code: 'TFT', name: 'Thyroid Function Test (TSH, T3, T4)', category: 'Hormones & Fertility', department: 'Endocrinology',
		sampleType: 'Serum', price: 22000, turnaroundHours: 24, reportStyle: 'parameters',
		parameters: [n('TSH', 'mIU/L', 0.4, 4.0), n('Free T3', 'pmol/L', 3.1, 6.8), n('Free T4', 'pmol/L', 12, 22)]
	},
	{
		code: 'FHP', name: 'Female Hormonal Profile', category: 'Hormones & Fertility', department: 'Endocrinology',
		sampleType: 'Serum', price: 35000, turnaroundHours: 48, reportStyle: 'parameters',
		description: 'FSH, LH, Prolactin, Progesterone and Oestradiol.',
		parameters: [
			n('FSH', 'mIU/mL', 3.5, 12.5, 'Follicular 3.5–12.5'), n('LH', 'mIU/mL', 2.4, 12.6, 'Follicular 2.4–12.6'),
			n('Prolactin', 'ng/mL', 4.8, 23.3), n('Progesterone', 'ng/mL', 0.2, 1.5, 'Follicular 0.2–1.5'),
			n('Oestradiol (E2)', 'pg/mL', 12.5, 166, 'Follicular 12.5–166')
		]
	},
	{
		code: 'TESTO', name: 'Testosterone (Total)', category: 'Hormones & Fertility', department: 'Endocrinology',
		sampleType: 'Serum', price: 10000, turnaroundHours: 24, reportStyle: 'parameters',
		parameters: [n('Total Testosterone', 'ng/dL', 264, 916)]
	},
	{
		code: 'BHCG', name: 'Serum β-hCG (Quantitative)', category: 'Hormones & Fertility', department: 'Endocrinology',
		sampleType: 'Serum', price: 10000, turnaroundHours: 12, reportStyle: 'parameters',
		parameters: [n('β-hCG', 'mIU/mL', 0, 5, 'Non-pregnant < 5')]
	},
	// Cardiac
	{
		code: 'TROP', name: 'Troponin I (High Sensitivity)', category: 'Cardiac', department: 'Clinical Chemistry',
		sampleType: 'Serum', price: 18000, turnaroundHours: 2, reportStyle: 'parameters',
		parameters: [n('hs-Troponin I', 'ng/L', 0, 34)]
	},
	{
		code: 'ECG', name: 'Electrocardiogram (12-lead ECG)', category: 'Cardiac', department: 'Cardiology',
		sampleType: 'Imaging (No sample)', price: 10000, turnaroundHours: 2, reportStyle: 'narrative',
		parameters: []
	},
	// Molecular
	{
		code: 'HBVDNA', name: 'Hepatitis B Viral Load (PCR)', category: 'Molecular / PCR', department: 'Molecular Diagnostics',
		sampleType: 'Plasma (Citrate)', price: 65000, turnaroundHours: 120, reportStyle: 'parameters',
		parameters: [n('HBV DNA', 'IU/mL', undefined, undefined, 'Target not detected'), t('Log value')]
	},
	{
		code: 'HIVVL', name: 'HIV-1 Viral Load (PCR)', category: 'Molecular / PCR', department: 'Molecular Diagnostics',
		sampleType: 'Plasma (Citrate)', price: 55000, turnaroundHours: 120, reportStyle: 'parameters',
		parameters: [n('HIV-1 RNA', 'copies/mL', undefined, undefined, 'Target not detected'), t('Log value')]
	},
	// Imaging
	{
		code: 'PELV', name: 'Pelvic Ultrasound Scan', category: 'Imaging & Radiology', department: 'Radiology & Imaging',
		sampleType: 'Imaging (No sample)', price: 10000, turnaroundHours: 2, reportStyle: 'narrative',
		preparation: 'Drink 1 litre of water one hour before the scan; do not empty bladder.',
		parameters: []
	},
	{
		code: 'ABDO', name: 'Abdominal Ultrasound Scan', category: 'Imaging & Radiology', department: 'Radiology & Imaging',
		sampleType: 'Imaging (No sample)', price: 12000, turnaroundHours: 2, reportStyle: 'narrative', parameters: []
	},
	{
		code: 'OBS', name: 'Obstetric Ultrasound Scan', category: 'Imaging & Radiology', department: 'Radiology & Imaging',
		sampleType: 'Imaging (No sample)', price: 10000, turnaroundHours: 2, reportStyle: 'narrative', parameters: []
	},
	{
		code: 'CXR', name: 'Chest X-Ray (PA View)', category: 'Imaging & Radiology', department: 'Radiology & Imaging',
		sampleType: 'Imaging (No sample)', price: 15000, turnaroundHours: 4, reportStyle: 'narrative', parameters: []
	},
	{
		code: 'BREAST', name: 'Breast Ultrasound Scan', category: 'Imaging & Radiology', department: 'Radiology & Imaging',
		sampleType: 'Imaging (No sample)', price: 15000, turnaroundHours: 2, reportStyle: 'narrative', parameters: []
	},
	// Wellness
	{
		code: 'PEMP', name: 'Pre-Employment Medical Package', category: 'Wellness Packages', department: 'Clinical Chemistry',
		sampleType: 'Serum', price: 28000, turnaroundHours: 24, reportStyle: 'parameters',
		description: 'FBC, Blood group, Genotype, HBsAg, HCV, RVS, Urinalysis, Chest X-ray summary.',
		parameters: [t('FBC summary'), t('Blood group'), t('Genotype'), o('HBsAg', REACTIVE, 'Non-Reactive'), o('Anti-HCV', REACTIVE, 'Non-Reactive'), o('HIV 1 & 2', REACTIVE, 'Non-Reactive'), t('Urinalysis summary'), t('Chest X-ray summary')]
	},
	{
		code: 'ANC', name: 'Antenatal Booking Profile', category: 'Wellness Packages', department: 'Haematology',
		sampleType: 'Whole Blood (EDTA)', price: 24000, turnaroundHours: 24, reportStyle: 'parameters',
		parameters: [n('PCV', '%', 33, 45), t('Blood group & Rhesus'), t('Genotype'), o('HBsAg', REACTIVE, 'Non-Reactive'), o('VDRL', REACTIVE, 'Non-Reactive'), o('HIV 1 & 2', REACTIVE, 'Non-Reactive'), t('Urinalysis summary')]
	},
	{
		code: 'EXEC', name: 'Executive Wellness Check', category: 'Wellness Packages', department: 'Clinical Chemistry',
		sampleType: 'Serum', price: 85000, turnaroundHours: 48, reportStyle: 'parameters',
		description: 'FBC, Lipid profile, E/U/Cr, LFT, FBS, HbA1c, PSA/Pap, Urinalysis, ECG.',
		parameters: [t('FBC summary'), t('Lipid profile summary'), t('E/U/Cr summary'), t('LFT summary'), t('Glycaemic status'), t('PSA / Cervical screen'), t('Urinalysis summary'), t('ECG summary')]
	}
];
