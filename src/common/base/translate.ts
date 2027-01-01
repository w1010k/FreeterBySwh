/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * One `translate-texts` call. The widget collects at most this much in a round, and a longer page takes more rounds.
 * Main refuses more.
 */
export const translateMaxItems = 500;
export const translateMaxChars = 50000;
/** The widget leaves a longer text as it is, so one text always fits in one request to the translation service. */
export const translateMaxTextChars = 4000;
