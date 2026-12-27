// Airport codes covering Alaska & Hawaiian's route network plus major oneworld hubs —
// enough to cover almost anything that shows up in a real Atmos activity description.
export const AIRPORTS = [
  ["ANC", "Anchorage, AK"], ["FAI", "Fairbanks, AK"], ["JNU", "Juneau, AK"], ["KTN", "Ketchikan, AK"],
  ["SIT", "Sitka, AK"], ["ADQ", "Kodiak, AK"], ["BET", "Bethel, AK"], ["OTZ", "Kotzebue, AK"],
  ["OME", "Nome, AK"], ["BRW", "Utqiagvik (Barrow), AK"], ["CDV", "Cordova, AK"], ["YAK", "Yakutat, AK"],
  ["PSG", "Petersburg, AK"], ["WRG", "Wrangell, AK"], ["SEA", "Seattle, WA"], ["PDX", "Portland, OR"],
  ["GEG", "Spokane, WA"], ["BLI", "Bellingham, WA"], ["EUG", "Eugene, OR"], ["RDM", "Redmond/Bend, OR"],
  ["MFR", "Medford, OR"], ["BOI", "Boise, ID"], ["SFO", "San Francisco, CA"], ["OAK", "Oakland, CA"],
  ["SJC", "San Jose, CA"], ["SAC", "Sacramento, CA"], ["LAX", "Los Angeles, CA"], ["SAN", "San Diego, CA"],
  ["SNA", "Orange County (Santa Ana), CA"], ["BUR", "Burbank, CA"], ["ONT", "Ontario, CA"],
  ["FAT", "Fresno, CA"], ["SBA", "Santa Barbara, CA"], ["LGB", "Long Beach, CA"], ["PSP", "Palm Springs, CA"],
  ["LAS", "Las Vegas, NV"], ["RNO", "Reno, NV"], ["PHX", "Phoenix, AZ"], ["TUS", "Tucson, AZ"],
  ["SLC", "Salt Lake City, UT"], ["DEN", "Denver, CO"], ["ABQ", "Albuquerque, NM"], ["MSP", "Minneapolis, MN"],
  ["ORD", "Chicago, IL"], ["MDW", "Chicago (Midway), IL"], ["DFW", "Dallas/Fort Worth, TX"],
  ["DAL", "Dallas (Love Field), TX"], ["IAH", "Houston, TX"], ["AUS", "Austin, TX"], ["SAT", "San Antonio, TX"],
  ["MSY", "New Orleans, LA"], ["STL", "St. Louis, MO"], ["MCI", "Kansas City, MO"], ["MKE", "Milwaukee, WI"],
  ["DTW", "Detroit, MI"], ["CLE", "Cleveland, OH"], ["CMH", "Columbus, OH"], ["CVG", "Cincinnati, OH"],
  ["PIT", "Pittsburgh, PA"], ["ATL", "Atlanta, GA"], ["MIA", "Miami, FL"], ["FLL", "Fort Lauderdale, FL"],
  ["MCO", "Orlando, FL"], ["TPA", "Tampa, FL"], ["JAX", "Jacksonville, FL"], ["RSW", "Fort Myers, FL"],
  ["CLT", "Charlotte, NC"], ["RDU", "Raleigh-Durham, NC"], ["BNA", "Nashville, TN"], ["MEM", "Memphis, TN"],
  ["IND", "Indianapolis, IN"], ["BWI", "Baltimore, MD"], ["DCA", "Washington, DC (Reagan)"],
  ["IAD", "Washington, DC (Dulles)"], ["PHL", "Philadelphia, PA"], ["JFK", "New York (JFK), NY"],
  ["LGA", "New York (LaGuardia), NY"], ["EWR", "Newark, NJ"], ["BOS", "Boston, MA"], ["PVD", "Providence, RI"],
  ["BDL", "Hartford, CT"], ["HNL", "Honolulu, Oahu, HI"], ["OGG", "Kahului, Maui, HI"],
  ["KOA", "Kailua-Kona, Big Island, HI"], ["ITO", "Hilo, Big Island, HI"], ["LIH", "Lihue, Kauai, HI"],
  ["MKK", "Molokai, HI"], ["LNY", "Lanai, HI"], ["JHM", "Kapalua, Maui, HI"], ["YVR", "Vancouver, Canada"],
  ["YYC", "Calgary, Canada"], ["YEG", "Edmonton, Canada"], ["YYZ", "Toronto, Canada"], ["YUL", "Montreal, Canada"],
  ["CUN", "Cancun, Mexico"], ["PVR", "Puerto Vallarta, Mexico"], ["SJD", "Los Cabos, Mexico"],
  ["MEX", "Mexico City, Mexico"], ["GDL", "Guadalajara, Mexico"], ["LIR", "Liberia, Costa Rica"],
  ["SJO", "San Jose, Costa Rica"], ["BZE", "Belize City, Belize"], ["NRT", "Tokyo (Narita), Japan"],
  ["HND", "Tokyo (Haneda), Japan"], ["CTS", "Sapporo, Japan"], ["KIX", "Osaka, Japan"], ["ICN", "Seoul, South Korea"],
  ["TPE", "Taipei, Taiwan"], ["HKG", "Hong Kong"], ["PPT", "Papeete, Tahiti"], ["LHR", "London (Heathrow), UK"],
  ["CDG", "Paris (Charles de Gaulle), France"], ["DXB", "Dubai, UAE"], ["DOH", "Doha, Qatar"],
  ["SYD", "Sydney, Australia"], ["AKL", "Auckland, New Zealand"], ["GUM", "Guam"],
];

export function searchAirports(query) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return AIRPORTS.filter(([code, city]) => code.toLowerCase().includes(q) || city.toLowerCase().includes(q)).slice(
    0,
    30
  );
}

// "Las Vegas, NV" -> "Las Vegas"; "Tokyo (Haneda), Japan" -> "Tokyo".
export function cityOf(code) {
  const hit = AIRPORTS.find(([c]) => c === code);
  return hit ? hit[1].split(/[,(]/)[0].trim() : code;
}

const AIRLINES = { AS: "Alaska Airlines", HA: "Hawaiian Airlines" };
export function autoDescription({ origin, destination, flightNumber, fareClass }) {
  if (origin.length !== 3 || destination.length !== 3) return "";
  return [AIRLINES[flightNumber.slice(0, 2)] || "Flight", `${origin}-${destination}`, flightNumber, fareClass]
    .filter(Boolean)
    .join(" ");
}
