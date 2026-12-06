import type Database from "better-sqlite3-multiple-ciphers";

export interface CommunityLookupSeed {
  id: string;
  listKey: "religion" | "caste" | "denomination";
  parentId: string | null;
  labelEn: string;
  rank: number;
}

export const COMMUNITY_LOOKUPS: CommunityLookupSeed[] = [
  // Religions
  { id: "rel_hindu", listKey: "religion", parentId: null, labelEn: "Hindu", rank: 1 },
  { id: "rel_christian", listKey: "religion", parentId: null, labelEn: "Christian", rank: 2 },

  // Hindu Castes (sorted alphabetically via rank=1 + labelEn, "Other" last via rank=999)
  { id: "caste_adi_andhra", listKey: "caste", parentId: "rel_hindu", labelEn: "Adi Andhra", rank: 1 },
  { id: "caste_adi_dravida", listKey: "caste", parentId: "rel_hindu", labelEn: "Adi Dravida", rank: 1 },
  { id: "caste_agarwal", listKey: "caste", parentId: "rel_hindu", labelEn: "Agarwal", rank: 1 },
  { id: "caste_agnikula_kshatriya", listKey: "caste", parentId: "rel_hindu", labelEn: "Agnikula Kshatriya", rank: 1 },
  { id: "caste_arora", listKey: "caste", parentId: "rel_hindu", labelEn: "Arora", rank: 1 },
  { id: "caste_vyshya", listKey: "caste", parentId: "rel_hindu", labelEn: "Arya Vysya", rank: 1 },
  { id: "caste_balija", listKey: "caste", parentId: "rel_hindu", labelEn: "Balija", rank: 1 },
  { id: "caste_bania", listKey: "caste", parentId: "rel_hindu", labelEn: "Bania", rank: 1 },
  { id: "caste_bestha", listKey: "caste", parentId: "rel_hindu", labelEn: "Bestha", rank: 1 },
  { id: "caste_bhandari", listKey: "caste", parentId: "rel_hindu", labelEn: "Bhandari", rank: 1 },
  { id: "caste_bhatraju", listKey: "caste", parentId: "rel_hindu", labelEn: "Bhatraju", rank: 1 },
  { id: "caste_bhovi", listKey: "caste", parentId: "rel_hindu", labelEn: "Bhovi", rank: 1 },
  { id: "caste_billava", listKey: "caste", parentId: "rel_hindu", labelEn: "Billava", rank: 1 },
  { id: "caste_boya", listKey: "caste", parentId: "rel_hindu", labelEn: "Boya / Valmiki", rank: 1 },
  { id: "caste_brahmin", listKey: "caste", parentId: "rel_hindu", labelEn: "Brahmin", rank: 1 },
  { id: "caste_brahmin_deshastha", listKey: "caste", parentId: "rel_hindu", labelEn: "Brahmin - Deshastha", rank: 1 },
  { id: "caste_brahmin_iyer_iyengar", listKey: "caste", parentId: "rel_hindu", labelEn: "Brahmin - Iyer / Iyengar", rank: 1 },
  { id: "caste_brahmin_madhwa", listKey: "caste", parentId: "rel_hindu", labelEn: "Brahmin - Madhwa", rank: 1 },
  { id: "caste_brahmin_niyogi", listKey: "caste", parentId: "rel_hindu", labelEn: "Brahmin - Niyogi", rank: 1 },
  { id: "caste_brahmin_vaidiki", listKey: "caste", parentId: "rel_hindu", labelEn: "Brahmin - Vaidiki", rank: 1 },
  { id: "caste_bunt", listKey: "caste", parentId: "rel_hindu", labelEn: "Bunt / Shetty", rank: 1 },
  { id: "caste_no_bar", listKey: "caste", parentId: "rel_hindu", labelEn: "Caste No Bar", rank: 998 },
  { id: "caste_chakali", listKey: "caste", parentId: "rel_hindu", labelEn: "Chakali / Rajaka", rank: 1 },
  { id: "caste_chettiar", listKey: "caste", parentId: "rel_hindu", labelEn: "Chettiar", rank: 1 },
  { id: "caste_devanga", listKey: "caste", parentId: "rel_hindu", labelEn: "Devanga", rank: 1 },
  { id: "caste_dudekula", listKey: "caste", parentId: "rel_hindu", labelEn: "Dudekula", rank: 1 },
  { id: "caste_goud", listKey: "caste", parentId: "rel_hindu", labelEn: "Ediga / Goud", rank: 1 },
  { id: "caste_ezhava", listKey: "caste", parentId: "rel_hindu", labelEn: "Ezhava", rank: 1 },
  { id: "caste_gangaputra", listKey: "caste", parentId: "rel_hindu", labelEn: "Gangaputra", rank: 1 },
  { id: "caste_gavara", listKey: "caste", parentId: "rel_hindu", labelEn: "Gavara", rank: 1 },
  { id: "caste_gosangi", listKey: "caste", parentId: "rel_hindu", labelEn: "Gosangi", rank: 1 },
  { id: "caste_gounder", listKey: "caste", parentId: "rel_hindu", labelEn: "Gounder", rank: 1 },
  { id: "caste_gujjar", listKey: "caste", parentId: "rel_hindu", labelEn: "Gujjar", rank: 1 },
  { id: "caste_gupta", listKey: "caste", parentId: "rel_hindu", labelEn: "Gupta", rank: 1 },
  { id: "caste_jat", listKey: "caste", parentId: "rel_hindu", labelEn: "Jat", rank: 1 },
  { id: "caste_kalar", listKey: "caste", parentId: "rel_hindu", labelEn: "Kalar", rank: 1 },
  { id: "caste_kalita", listKey: "caste", parentId: "rel_hindu", labelEn: "Kalita", rank: 1 },
  { id: "caste_kamma", listKey: "caste", parentId: "rel_hindu", labelEn: "Kamma", rank: 1 },
  { id: "caste_kapu", listKey: "caste", parentId: "rel_hindu", labelEn: "Kapu", rank: 1 },
  { id: "caste_karuneegar", listKey: "caste", parentId: "rel_hindu", labelEn: "Karuneegar", rank: 1 },
  { id: "caste_kayastha", listKey: "caste", parentId: "rel_hindu", labelEn: "Kayastha", rank: 1 },
  { id: "caste_khatri", listKey: "caste", parentId: "rel_hindu", labelEn: "Khatri", rank: 1 },
  { id: "caste_koli", listKey: "caste", parentId: "rel_hindu", labelEn: "Koli", rank: 1 },
  { id: "caste_komati", listKey: "caste", parentId: "rel_hindu", labelEn: "Komati", rank: 1 },
  { id: "caste_kongu_vellalar", listKey: "caste", parentId: "rel_hindu", labelEn: "Kongu Vellalar", rank: 1 },
  { id: "caste_koppula_velama", listKey: "caste", parentId: "rel_hindu", labelEn: "Koppula Velama", rank: 1 },
  { id: "caste_kshatriya_raju", listKey: "caste", parentId: "rel_hindu", labelEn: "Kshatriya / Raju", rank: 1 },
  { id: "caste_kummara", listKey: "caste", parentId: "rel_hindu", labelEn: "Kulala / Kummara", rank: 1 },
  { id: "caste_kurmi", listKey: "caste", parentId: "rel_hindu", labelEn: "Kurmi", rank: 1 },
  { id: "caste_kuruba", listKey: "caste", parentId: "rel_hindu", labelEn: "Kuruba / Kuruma", rank: 1 },
  { id: "caste_lambadi", listKey: "caste", parentId: "rel_hindu", labelEn: "Lambadi / Banjara", rank: 1 },
  { id: "caste_lingayat", listKey: "caste", parentId: "rel_hindu", labelEn: "Lingayat / Veerashaiva", rank: 1 },
  { id: "caste_madiga", listKey: "caste", parentId: "rel_hindu", labelEn: "Madiga", rank: 1 },
  { id: "caste_mala", listKey: "caste", parentId: "rel_hindu", labelEn: "Mala", rank: 1 },
  { id: "caste_mali", listKey: "caste", parentId: "rel_hindu", labelEn: "Mali", rank: 1 },
  { id: "caste_nayee_brahmin", listKey: "caste", parentId: "rel_hindu", labelEn: "Mangali / Nayee Brahmin", rank: 1 },
  { id: "caste_maratha", listKey: "caste", parentId: "rel_hindu", labelEn: "Maratha", rank: 1 },
  { id: "caste_marwari", listKey: "caste", parentId: "rel_hindu", labelEn: "Marwari", rank: 1 },
  { id: "caste_maurya", listKey: "caste", parentId: "rel_hindu", labelEn: "Maurya", rank: 1 },
  { id: "caste_medara", listKey: "caste", parentId: "rel_hindu", labelEn: "Medara", rank: 1 },
  { id: "caste_mudaliar", listKey: "caste", parentId: "rel_hindu", labelEn: "Mudaliar", rank: 1 },
  { id: "caste_mudiraj", listKey: "caste", parentId: "rel_hindu", labelEn: "Mudiraj / Mutharasi", rank: 1 },
  { id: "caste_munnuru_kapu", listKey: "caste", parentId: "rel_hindu", labelEn: "Munnuru Kapu", rank: 1 },
  { id: "caste_nadar", listKey: "caste", parentId: "rel_hindu", labelEn: "Nadar", rank: 1 },
  { id: "caste_naidu", listKey: "caste", parentId: "rel_hindu", labelEn: "Naidu", rank: 1 },
  { id: "caste_nair", listKey: "caste", parentId: "rel_hindu", labelEn: "Nair", rank: 1 },
  { id: "caste_ontari", listKey: "caste", parentId: "rel_hindu", labelEn: "Ontari", rank: 1 },
  { id: "caste_padmashali", listKey: "caste", parentId: "rel_hindu", labelEn: "Padmashali", rank: 1 },
  { id: "caste_patel", listKey: "caste", parentId: "rel_hindu", labelEn: "Patel / Patidar", rank: 1 },
  { id: "caste_perika", listKey: "caste", parentId: "rel_hindu", labelEn: "Perika", rank: 1 },
  { id: "caste_pillai", listKey: "caste", parentId: "rel_hindu", labelEn: "Pillai", rank: 1 },
  { id: "caste_poosala", listKey: "caste", parentId: "rel_hindu", labelEn: "Poosala", rank: 1 },
  { id: "caste_rajput", listKey: "caste", parentId: "rel_hindu", labelEn: "Rajput", rank: 1 },
  { id: "caste_reddy", listKey: "caste", parentId: "rel_hindu", labelEn: "Reddy", rank: 1 },
  { id: "caste_relli", listKey: "caste", parentId: "rel_hindu", labelEn: "Relli", rank: 1 },
  { id: "caste_saini", listKey: "caste", parentId: "rel_hindu", labelEn: "Saini", rank: 1 },
  { id: "caste_sc", listKey: "caste", parentId: "rel_hindu", labelEn: "Scheduled Caste (SC)", rank: 1 },
  { id: "caste_st", listKey: "caste", parentId: "rel_hindu", labelEn: "Scheduled Tribe (ST)", rank: 1 },
  { id: "caste_segidi", listKey: "caste", parentId: "rel_hindu", labelEn: "Segidi", rank: 1 },
  { id: "caste_senai_thalaivar", listKey: "caste", parentId: "rel_hindu", labelEn: "Senai Thalaivar", rank: 1 },
  { id: "caste_setti_balija", listKey: "caste", parentId: "rel_hindu", labelEn: "Setti Balija", rank: 1 },
  { id: "caste_sindhi", listKey: "caste", parentId: "rel_hindu", labelEn: "Sindhi", rank: 1 },
  { id: "caste_sonar", listKey: "caste", parentId: "rel_hindu", labelEn: "Sonar", rank: 1 },
  { id: "caste_srisayana", listKey: "caste", parentId: "rel_hindu", labelEn: "Srisayana", rank: 1 },
  { id: "caste_telaga", listKey: "caste", parentId: "rel_hindu", labelEn: "Telaga", rank: 1 },
  { id: "caste_teli", listKey: "caste", parentId: "rel_hindu", labelEn: "Teli", rank: 1 },
  { id: "caste_thevar", listKey: "caste", parentId: "rel_hindu", labelEn: "Thevar / Mukkulathor", rank: 1 },
  { id: "caste_thogata", listKey: "caste", parentId: "rel_hindu", labelEn: "Thogata Veera Kshatriya", rank: 1 },
  { id: "caste_turpu_kapu", listKey: "caste", parentId: "rel_hindu", labelEn: "Turpu Kapu", rank: 1 },
  { id: "caste_uppara", listKey: "caste", parentId: "rel_hindu", labelEn: "Uppara / Sagara", rank: 1 },
  { id: "caste_vaddera", listKey: "caste", parentId: "rel_hindu", labelEn: "Vaddera", rank: 1 },
  { id: "caste_vaishnav", listKey: "caste", parentId: "rel_hindu", labelEn: "Vaishnav", rank: 1 },
  { id: "caste_vanniyar", listKey: "caste", parentId: "rel_hindu", labelEn: "Vanniyar", rank: 1 },
  { id: "caste_velama", listKey: "caste", parentId: "rel_hindu", labelEn: "Velama", rank: 1 },
  { id: "caste_vellalar", listKey: "caste", parentId: "rel_hindu", labelEn: "Vellalar", rank: 1 },
  { id: "caste_vishwakarma", listKey: "caste", parentId: "rel_hindu", labelEn: "Vishwakarma / Viswabrahmin", rank: 1 },
  { id: "caste_vokkaliga", listKey: "caste", parentId: "rel_hindu", labelEn: "Vokkaliga", rank: 1 },
  { id: "caste_yadav", listKey: "caste", parentId: "rel_hindu", labelEn: "Yadav", rank: 1 },
  { id: "caste_other_hindu", listKey: "caste", parentId: "rel_hindu", labelEn: "Other Hindu Caste (please specify)", rank: 999 },

  // Christian Denominations (sorted alphabetically via rank=1 + labelEn, "No Bar"/"Other" last)
  { id: "den_sda", listKey: "denomination", parentId: "rel_christian", labelEn: "Adventist (Seventh-day Adventist)", rank: 1 },
  { id: "den_anglican", listKey: "denomination", parentId: "rel_christian", labelEn: "Anglican", rank: 1 },
  { id: "den_apostolic", listKey: "denomination", parentId: "rel_christian", labelEn: "Apostolic", rank: 1 },
  { id: "den_assemblies_of_god", listKey: "denomination", parentId: "rel_christian", labelEn: "Assemblies of God", rank: 1 },
  { id: "den_baptist", listKey: "denomination", parentId: "rel_christian", labelEn: "Baptist", rank: 1 },
  { id: "den_born_again", listKey: "denomination", parentId: "rel_christian", labelEn: "Born Again", rank: 1 },
  { id: "den_brethren", listKey: "denomination", parentId: "rel_christian", labelEn: "Brethren", rank: 1 },
  { id: "den_reformed", listKey: "denomination", parentId: "rel_christian", labelEn: "Calvinist / Reformed", rank: 1 },
  { id: "den_latin_catholic", listKey: "denomination", parentId: "rel_christian", labelEn: "Catholic - Latin Rite", rank: 1 },
  { id: "den_syro_malabar", listKey: "denomination", parentId: "rel_christian", labelEn: "Catholic - Syro-Malabar", rank: 1 },
  { id: "den_syro_malankara", listKey: "denomination", parentId: "rel_christian", labelEn: "Catholic - Syro-Malankara", rank: 1 },
  { id: "den_chaldean_syrian", listKey: "denomination", parentId: "rel_christian", labelEn: "Chaldean Syrian", rank: 1 },
  { id: "den_church_of_christ", listKey: "denomination", parentId: "rel_christian", labelEn: "Church of Christ", rank: 1 },
  { id: "den_church_of_god", listKey: "denomination", parentId: "rel_christian", labelEn: "Church of God", rank: 1 },
  { id: "den_cni", listKey: "denomination", parentId: "rel_christian", labelEn: "CNI (Church of North India)", rank: 1 },
  { id: "den_csi", listKey: "denomination", parentId: "rel_christian", labelEn: "CSI (Church of South India)", rank: 1 },
  { id: "den_no_bar", listKey: "denomination", parentId: "rel_christian", labelEn: "Denomination No Bar", rank: 998 },
  { id: "den_eastern_orthodox", listKey: "denomination", parentId: "rel_christian", labelEn: "Eastern Orthodox", rank: 1 },
  { id: "den_evangelical", listKey: "denomination", parentId: "rel_christian", labelEn: "Evangelical", rank: 1 },
  { id: "den_full_gospel", listKey: "denomination", parentId: "rel_christian", labelEn: "Full Gospel", rank: 1 },
  { id: "den_ipc", listKey: "denomination", parentId: "rel_christian", labelEn: "Indian Pentecostal Church (IPC)", rank: 1 },
  { id: "den_jacobite", listKey: "denomination", parentId: "rel_christian", labelEn: "Jacobite Syrian Orthodox", rank: 1 },
  { id: "den_jehovahs_witnesses", listKey: "denomination", parentId: "rel_christian", labelEn: "Jehovah's Witnesses", rank: 1 },
  { id: "den_knanaya_catholic", listKey: "denomination", parentId: "rel_christian", labelEn: "Knanaya Catholic", rank: 1 },
  { id: "den_knanaya_jacobite", listKey: "denomination", parentId: "rel_christian", labelEn: "Knanaya Jacobite", rank: 1 },
  { id: "den_lutheran", listKey: "denomination", parentId: "rel_christian", labelEn: "Lutheran", rank: 1 },
  { id: "den_malankara_orthodox", listKey: "denomination", parentId: "rel_christian", labelEn: "Malankara Orthodox Syrian", rank: 1 },
  { id: "den_mar_thoma", listKey: "denomination", parentId: "rel_christian", labelEn: "Mar Thoma Syrian", rank: 1 },
  { id: "den_mennonite", listKey: "denomination", parentId: "rel_christian", labelEn: "Mennonite", rank: 1 },
  { id: "den_methodist", listKey: "denomination", parentId: "rel_christian", labelEn: "Methodist", rank: 1 },
  { id: "den_moravian", listKey: "denomination", parentId: "rel_christian", labelEn: "Moravian", rank: 1 },
  { id: "den_nazarene", listKey: "denomination", parentId: "rel_christian", labelEn: "Nazarene", rank: 1 },
  { id: "den_non_denominational", listKey: "denomination", parentId: "rel_christian", labelEn: "Non-Denominational Christian", rank: 1 },
  { id: "den_pentecostal", listKey: "denomination", parentId: "rel_christian", labelEn: "Pentecostal", rank: 1 },
  { id: "den_presbyterian", listKey: "denomination", parentId: "rel_christian", labelEn: "Presbyterian", rank: 1 },
  { id: "den_protestant", listKey: "denomination", parentId: "rel_christian", labelEn: "Protestant", rank: 1 },
  { id: "den_quaker", listKey: "denomination", parentId: "rel_christian", labelEn: "Quaker (Society of Friends)", rank: 1 },
  { id: "den_rc", listKey: "denomination", parentId: "rel_christian", labelEn: "Roman Catholic", rank: 1 },
  { id: "den_salvation_army", listKey: "denomination", parentId: "rel_christian", labelEn: "Salvation Army", rank: 1 },
  { id: "den_st_thomas_evangelical", listKey: "denomination", parentId: "rel_christian", labelEn: "St. Thomas Evangelical", rank: 1 },
  { id: "den_syrian_catholic", listKey: "denomination", parentId: "rel_christian", labelEn: "Syrian Catholic", rank: 1 },
  { id: "den_syrian_orthodox", listKey: "denomination", parentId: "rel_christian", labelEn: "Syrian Orthodox", rank: 1 },
  { id: "den_wesleyan", listKey: "denomination", parentId: "rel_christian", labelEn: "Wesleyan", rank: 1 },
  { id: "den_other_chr", listKey: "denomination", parentId: "rel_christian", labelEn: "Other Christian Denomination (please specify)", rank: 999 },
];

/**
 * Idempotently inserts all community lookups (religions, Hindu castes, Christian denominations)
 * and keeps sort ranks consistent even on already-migrated databases.
 */
export function ensureCommunityLookups(sqlite: Database.Database, now = Date.now()): void {
  const hasTable = sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'lookup_items'")
    .get();
  if (!hasTable) return;

  const insertLookup = sqlite.prepare(
    "INSERT OR IGNORE INTO lookup_items (id, list_key, parent_id, label_en, rank, active, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?)",
  );
  const syncRank = sqlite.prepare(
    "UPDATE lookup_items SET rank = ? WHERE id = ? AND rank != ?",
  );

  const tx = sqlite.transaction(() => {
    for (const item of COMMUNITY_LOOKUPS) {
      insertLookup.run(item.id, item.listKey, item.parentId, item.labelEn, item.rank, now);
      syncRank.run(item.rank, item.id, item.rank);
    }
  });

  tx();
}
