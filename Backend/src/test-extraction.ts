
import { extractSimInformation } from "./services/information-extraction.service";

const sampleOcrText = `
Ta So MD
AAN INDONESIA DRIVING LICENSE
SURAT IZIN MENGEMUDI C
3242-7707-000031
1. SANDRA ZULVIKAR SYAM
2. KENDARI, 01-07-1977
3. A-PRIA
PT 4 JL LAUTE INO. 92
MANDONGA
KENDARI
PEGAWAI NEGERI
A3 AA mo. 16.06.2028
`;

const result = extractSimInformation(sampleOcrText);

console.log(JSON.stringify(result, null, 2));
