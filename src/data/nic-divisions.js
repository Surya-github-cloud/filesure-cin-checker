// NIC-2008 divisions used for the 5-digit industry code in a CIN (characters 2-6).
//
// Source: National Industrial Classification 2008, Ministry of Statistics and
// Programme Implementation (MoSPI). Only the 88 two-digit divisions are stored
// here; they are enough to explain the broad sector of an industry code.
//
// A CIN keeps the industry code it was given at incorporation. CINs issued
// before NIC-2008 came in (around 2009) may carry a code from an older NIC
// version, so an unknown division is a note for the reader, not an error.

export const NIC_SECTIONS = [
  { letter: 'A', from: 1, to: 3, name: 'Agriculture, forestry and fishing' },
  { letter: 'B', from: 5, to: 9, name: 'Mining and quarrying' },
  { letter: 'C', from: 10, to: 33, name: 'Manufacturing' },
  { letter: 'D', from: 35, to: 35, name: 'Electricity, gas, steam and air conditioning supply' },
  { letter: 'E', from: 36, to: 39, name: 'Water supply; sewerage, waste management and remediation activities' },
  { letter: 'F', from: 41, to: 43, name: 'Construction' },
  { letter: 'G', from: 45, to: 47, name: 'Wholesale and retail trade; repair of motor vehicles and motorcycles' },
  { letter: 'H', from: 49, to: 53, name: 'Transportation and storage' },
  { letter: 'I', from: 55, to: 56, name: 'Accommodation and food service activities' },
  { letter: 'J', from: 58, to: 63, name: 'Information and communication' },
  { letter: 'K', from: 64, to: 66, name: 'Financial and insurance activities' },
  { letter: 'L', from: 68, to: 68, name: 'Real estate activities' },
  { letter: 'M', from: 69, to: 75, name: 'Professional, scientific and technical activities' },
  { letter: 'N', from: 77, to: 82, name: 'Administrative and support service activities' },
  { letter: 'O', from: 84, to: 84, name: 'Public administration and defence; compulsory social security' },
  { letter: 'P', from: 85, to: 85, name: 'Education' },
  { letter: 'Q', from: 86, to: 88, name: 'Human health and social work activities' },
  { letter: 'R', from: 90, to: 93, name: 'Arts, entertainment and recreation' },
  { letter: 'S', from: 94, to: 96, name: 'Other service activities' },
  { letter: 'T', from: 97, to: 98, name: 'Activities of households as employers; undifferentiated goods- and services-producing activities of households for own use' },
  { letter: 'U', from: 99, to: 99, name: 'Activities of extraterritorial organizations and bodies' },
];

export const NIC_DIVISIONS = {
  '01': 'Crop and animal production, hunting and related service activities',
  '02': 'Forestry and logging',
  '03': 'Fishing and aquaculture',
  '05': 'Mining of coal and lignite',
  '06': 'Extraction of crude petroleum and natural gas',
  '07': 'Mining of metal ores',
  '08': 'Other mining and quarrying',
  '09': 'Mining support service activities',
  '10': 'Manufacture of food products',
  '11': 'Manufacture of beverages',
  '12': 'Manufacture of tobacco products',
  '13': 'Manufacture of textiles',
  '14': 'Manufacture of wearing apparel',
  '15': 'Manufacture of leather and related products',
  '16': 'Manufacture of wood and products of wood and cork, except furniture; manufacture of articles of straw and plaiting materials',
  '17': 'Manufacture of paper and paper products',
  '18': 'Printing and reproduction of recorded media',
  '19': 'Manufacture of coke and refined petroleum products',
  '20': 'Manufacture of chemicals and chemical products',
  '21': 'Manufacture of pharmaceuticals, medicinal chemical and botanical products',
  '22': 'Manufacture of rubber and plastics products',
  '23': 'Manufacture of other non-metallic mineral products',
  '24': 'Manufacture of basic metals',
  '25': 'Manufacture of fabricated metal products, except machinery and equipment',
  '26': 'Manufacture of computer, electronic and optical products',
  '27': 'Manufacture of electrical equipment',
  '28': 'Manufacture of machinery and equipment n.e.c.',
  '29': 'Manufacture of motor vehicles, trailers and semi-trailers',
  '30': 'Manufacture of other transport equipment',
  '31': 'Manufacture of furniture',
  '32': 'Other manufacturing',
  '33': 'Repair and installation of machinery and equipment',
  '35': 'Electricity, gas, steam and air conditioning supply',
  '36': 'Water collection, treatment and supply',
  '37': 'Sewerage',
  '38': 'Waste collection, treatment and disposal activities; materials recovery',
  '39': 'Remediation activities and other waste management services',
  '41': 'Construction of buildings',
  '42': 'Civil engineering',
  '43': 'Specialized construction activities',
  '45': 'Wholesale and retail trade and repair of motor vehicles and motorcycles',
  '46': 'Wholesale trade, except of motor vehicles and motorcycles',
  '47': 'Retail trade, except of motor vehicles and motorcycles',
  '49': 'Land transport and transport via pipelines',
  '50': 'Water transport',
  '51': 'Air transport',
  '52': 'Warehousing and support activities for transportation',
  '53': 'Postal and courier activities',
  '55': 'Accommodation',
  '56': 'Food and beverage service activities',
  '58': 'Publishing activities',
  '59': 'Motion picture, video and television programme production, sound recording and music publishing activities',
  '60': 'Broadcasting and programming activities',
  '61': 'Telecommunications',
  '62': 'Computer programming, consultancy and related activities',
  '63': 'Information service activities',
  '64': 'Financial service activities, except insurance and pension funding',
  '65': 'Insurance, reinsurance and pension funding, except compulsory social security',
  '66': 'Other financial activities',
  '68': 'Real estate activities',
  '69': 'Legal and accounting activities',
  '70': 'Activities of head offices; management consultancy activities',
  '71': 'Architecture and engineering activities; technical testing and analysis',
  '72': 'Scientific research and development',
  '73': 'Advertising and market research',
  '74': 'Other professional, scientific and technical activities',
  '75': 'Veterinary activities',
  '77': 'Rental and leasing activities',
  '78': 'Employment activities',
  '79': 'Travel agency, tour operator and other reservation service activities',
  '80': 'Security and investigation activities',
  '81': 'Services to buildings and landscape activities',
  '82': 'Office administrative, office support and other business support activities',
  '84': 'Public administration and defence; compulsory social security',
  '85': 'Education',
  '86': 'Human health activities',
  '87': 'Residential care activities',
  '88': 'Social work activities without accommodation',
  '90': 'Creative, arts and entertainment activities',
  '91': 'Libraries, archives, museums and other cultural activities',
  '92': 'Gambling and betting activities',
  '93': 'Sports activities and amusement and recreation activities',
  '94': 'Activities of membership organizations',
  '95': 'Repair of computers and personal and household goods',
  '96': 'Other personal service activities',
  '97': 'Activities of households as employers of domestic personnel',
  '98': 'Undifferentiated goods- and services-producing activities of private households for own use',
  '99': 'Activities of extraterritorial organizations and bodies',
};

/**
 * Look up the NIC-2008 division for a 5-digit industry code.
 * @param {string} industryCode five digits
 * @returns {{ division: string, name: string, section: { letter: string, name: string } } | null}
 */
export function lookupNic(industryCode) {
  if (!/^\d{5}$/.test(industryCode)) return null;
  const division = industryCode.slice(0, 2);
  const name = NIC_DIVISIONS[division];
  if (!name) return null;
  const number = Number(division);
  const section = NIC_SECTIONS.find((s) => number >= s.from && number <= s.to);
  return {
    division,
    name,
    section: section ? { letter: section.letter, name: section.name } : null,
  };
}
