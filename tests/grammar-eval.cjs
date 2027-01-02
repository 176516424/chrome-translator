// Self-contained grammar evaluation corpus and runner. Zero external dependencies.
// Usage: node tests/grammar-eval.cjs [--json]
// Exported for tests/regression.cjs: { grammarEvalCases, evaluateGrammarEval }.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');

const root = path.resolve(__dirname, '..', 'extension');

// Same case format as tests/benchmark.cjs grammarCases (group/text/type/tense/voice/core/phrases),
// plus optional `pattern` for an explicit expected pattern string.
const grammarEvalCases = [
  // --- Existing benchmark corpus (8 groups, 30 cases) ---
  // Simple clauses (5)
  { group: 'simple', text: 'The system crashed.', pattern: 'S + V', type: 'simple', tense: '一般过去时', voice: '主动语态', core: true },
  { group: 'simple', text: 'We renewed the certificate.', pattern: 'S + V + O', type: 'simple', tense: '一般过去时', voice: '主动语态', core: true },
  { group: 'simple', text: 'The certificate is valid.', pattern: 'S + V + C', type: 'simple', tense: '一般现在时', voice: '系表结构', core: true },
  { group: 'simple', text: 'He sent me an email.', pattern: 'S + V + IO + DO', type: 'simple', tense: '一般过去时', voice: '主动语态', core: true },
  { group: 'simple', text: 'We found the configuration incorrect.', pattern: 'S + V + O + C', type: 'simple', tense: '一般过去时', voice: '主动语态', core: true },
  // Tense & voice (4)
  { group: 'tense', text: 'The certificate has been successfully renewed.', pattern: 'S + V · 疑似被动', type: 'simple', tense: '现在完成时', voice: '疑似被动语态', core: true },
  { group: 'tense', text: 'The system is being updated.', pattern: 'S + V · 疑似被动', type: 'simple', tense: '现在进行时', voice: '疑似被动语态', core: true },
  { group: 'tense', text: 'We will have finished the project.', pattern: 'S + V + O', type: 'simple', tense: '将来完成时', voice: '主动语态', core: true },
  { group: 'tense', text: 'We should check the system.', pattern: 'S + V + O', type: 'simple', tense: '情态动词', voice: '主动语态', core: true },
  // Explicit relative / object clauses (4)
  { group: 'clause', text: 'The system that was updated has failed.', pattern: 'S + V', type: '定语从句', tense: '现在完成时', voice: '主动语态', core: true },
  { group: 'clause', text: 'The engineer who fixed the server is happy.', pattern: 'S + V + C', type: '定语从句', tense: '一般现在时', voice: '系表结构', core: true },
  { group: 'clause', text: 'We believe that the server has failed.', pattern: 'S + V + O', type: '宾语从句', tense: '一般现在时', voice: '主动语态', core: true },
  { group: 'clause', text: 'We wonder whether she will come.', pattern: 'S + V + O', type: '宾语从句', tense: '一般现在时', voice: '主动语态', core: true },
  // Zero-that object clauses (3)
  { group: 'zero_that', text: 'We believe the certificate has been renewed.', pattern: 'S + V + O', type: '宾语从句', tense: '一般现在时', voice: '主动语态', core: true },
  { group: 'zero_that', text: 'She knows the server crashed.', pattern: 'S + V + O', type: '宾语从句', tense: '一般现在时', voice: '主动语态', core: true },
  { group: 'zero_that', text: 'I hope the team will pass the test.', pattern: 'S + V + O', type: '宾语从句', tense: '一般现在时', voice: '主动语态', core: true },
  // Adverbial clauses - leading & trailing (6)
  { group: 'adverbial', text: 'If it fails, we restart it.', pattern: 'S + V + O', type: '状语从句', tense: '一般现在时', voice: '主动语态', core: true },
  { group: 'adverbial', text: 'Although the server crashed, the team recovered the data.', pattern: 'S + V + O', type: '状语从句', tense: '一般过去时', voice: '主动语态', core: true },
  { group: 'adverbial', text: 'When the token expires, the client requests a new token.', pattern: 'S + V + O', type: '状语从句', tense: '一般现在时', voice: '主动语态', core: true },
  { group: 'adverbial', text: 'The client rejects the connection because the certificate expired.', pattern: 'S + V + O', type: '状语从句', tense: '一般现在时', voice: '主动语态', core: true },
  { group: 'adverbial', text: 'The service will wait until the database is ready.', pattern: 'S + V', type: '状语从句', tense: '一般将来时', voice: '主动语态', core: true },
  { group: 'adverbial', text: 'We ran the test before we deployed the update.', pattern: 'S + V + O', type: '状语从句', tense: '一般过去时', voice: '主动语态', core: true },
  // Compound sentences (3)
  { group: 'compound', text: 'The server crashed and the team fixed the issue.', pattern: 'S + V', type: '并列分句', tense: '一般过去时', voice: '主动语态', core: true },
  { group: 'compound', text: 'The test passed but the deployment failed.', pattern: 'S + V', type: '并列分句', tense: '一般过去时', voice: '主动语态', core: true },
  { group: 'compound', text: 'The cache was invalid so the client cleared the memory.', pattern: 'S + V + C', type: '并列分句', tense: '一般过去时', voice: '系表结构', core: true },
  // Yes/No questions (3)
  { group: 'question', text: 'Did the system send a new certificate?', pattern: '疑问句 · S + V + O', type: 'question', tense: '一般过去时', voice: '主动语态', core: true },
  { group: 'question', text: 'Has the team fixed the issue?', pattern: '疑问句 · S + V + O', type: 'question', tense: '现在完成时', voice: '主动语态', core: true },
  { group: 'question', text: 'Is the certificate valid?', pattern: '疑问句 · S + V + C', type: 'question', tense: '一般现在时', voice: '系表结构', core: true },
  // Fixed phrases & collocations (2)
  { group: 'phrase', text: 'The service depends on a valid certificate in order to verify requests.', pattern: 'S + V', type: 'simple', tense: '一般现在时', voice: '主动语态', core: true, phrases: ['depend on', 'in order to'] },
  { group: 'phrase', text: 'The team should focus on the problem instead of the cache.', pattern: 'S + V', type: 'simple', tense: '情态动词', voice: '主动语态', core: true, phrases: ['focus on', 'instead of'] },

  // --- Negative fixtures: formerly misjudged or conservative-fallback guards ---
  // Noun/verb ambiguity and compound-noun subjects (update/report/describe/request)
  { group: 'negative', text: 'The system update failed.', pattern: 'S + V', type: 'simple', tense: '一般过去时', voice: '主动语态', core: true, coreSubject: 'The system update', corePredicate: 'failed' },
  { group: 'negative', text: 'The report update failed.', pattern: 'S + V', type: 'simple', tense: '一般过去时', voice: '主动语态', core: true, coreSubject: 'The report update', corePredicate: 'failed' },
  { group: 'negative', text: 'The process update failed.', pattern: 'S + V', type: 'simple', tense: '一般过去时', voice: '主动语态', core: true, coreSubject: 'The process update', corePredicate: 'failed' },
  { group: 'negative', text: 'The automated update failed.', pattern: 'S + V', type: 'simple', tense: '一般过去时', voice: '主动语态', core: true, coreSubject: 'The automated update', corePredicate: 'failed' },
  { group: 'negative', text: 'The database update completed.', pattern: 'S + V', type: 'simple', tense: '一般过去时', voice: '主动语态', core: true, coreSubject: 'The database update', corePredicate: 'completed' },
  { group: 'negative', text: 'The configuration update caused the error.', pattern: 'S + V + O', type: 'simple', tense: '一般过去时', voice: '主动语态', core: true, coreSubject: 'The configuration update', corePredicate: 'caused' },
  { group: 'negative', text: 'The configuration update was successful.', pattern: 'S + V + C', type: 'simple', tense: '一般过去时', voice: '系表结构', core: true, coreSubject: 'The configuration update', corePredicate: 'was' },
  { group: 'negative', text: 'The report update was useful.', pattern: 'S + V + C', type: 'simple', tense: '一般过去时', voice: '系表结构', core: true, coreSubject: 'The report update', corePredicate: 'was' },
  { group: 'negative', text: 'The system update will fix the issue.', pattern: 'S + V + O', type: 'simple', tense: '一般将来时', voice: '主动语态', core: true, coreSubject: 'The system update', corePredicate: 'will fix' },
  { group: 'negative', text: 'The new report describes the issue.', pattern: 'S + V + O', type: 'simple', tense: '一般现在时', voice: '主动语态', core: true, coreSubject: 'The new report', corePredicate: 'describes' },
  { group: 'negative', text: 'That report describes the issue.', pattern: 'S + V + O', type: 'simple', tense: '一般现在时', voice: '主动语态', core: true, coreSubject: 'That report', corePredicate: 'describes' },
  { group: 'negative', text: 'The updated report describes the status.', pattern: 'S + V + O', type: 'simple', tense: '一般现在时', voice: '主动语态', core: true, coreSubject: 'The updated report', corePredicate: 'describes' },
  { group: 'negative', text: 'The team records the session.', pattern: 'S + V + O', type: 'simple', tense: '一般现在时', voice: '主动语态', core: true, coreSubject: 'The team', corePredicate: 'records' },
  { group: 'negative', text: 'The system records all authentication records.', pattern: 'S + V + O', type: 'simple', tense: '一般现在时', voice: '主动语态', core: true, coreSubject: 'The system', corePredicate: 'records' },
  { group: 'negative', text: 'The client request failed.', pattern: 'S + V', type: 'simple', tense: '一般过去时', voice: '主动语态', core: true, coreSubject: 'The client request', corePredicate: 'failed' },
  { group: 'negative', text: 'The team updated the report.', pattern: 'S + V + O', type: 'simple', tense: '一般过去时', voice: '主动语态', core: true, coreSubject: 'The team', corePredicate: 'updated' },
  { group: 'negative', text: 'The version released last week contains an error.', pattern: 'S + V + O', type: 'simple', tense: '一般现在时', voice: '主动语态', core: true, coreSubject: 'The version released last week', corePredicate: 'contains' },
  // Linking verb remain
  { group: 'negative', text: 'The system remains stable.', pattern: 'S + V + C', type: 'simple', tense: '一般现在时', voice: '系表结构', core: true, coreSubject: 'The system', corePredicate: 'remains' },
  { group: 'negative', text: 'The error remains unclear.', pattern: 'S + V + C', type: 'simple', tense: '一般现在时', voice: '系表结构', core: true, coreSubject: 'The error', corePredicate: 'remains' },
  { group: 'negative', text: 'The certificate remains valid.', pattern: 'S + V + C', type: 'simple', tense: '一般现在时', voice: '系表结构', core: true, coreSubject: 'The certificate', corePredicate: 'remains' },
  { group: 'negative', text: 'The system remained stable.', pattern: 'S + V + C', type: 'simple', tense: '一般过去时', voice: '系表结构', core: true, coreSubject: 'The system', corePredicate: 'remained' },
  // Participles: attributive adjectives, passive, reduced-relative postmodifiers
  { group: 'negative', text: 'The updated report is useful.', pattern: 'S + V + C', type: 'simple', tense: '一般现在时', voice: '系表结构', core: true, coreSubject: 'The updated report', corePredicate: 'is' },
  { group: 'negative', text: 'The updated system works.', pattern: 'S + V', type: 'simple', tense: '一般现在时', voice: '主动语态', core: true, coreSubject: 'The updated system', corePredicate: 'works' },
  { group: 'negative', text: 'The security issue was resolved.', pattern: 'S + V · 疑似被动', type: 'simple', tense: '一般过去时', voice: '疑似被动语态', core: true, coreSubject: 'The security issue', corePredicate: 'was resolved' },
  { group: 'negative', text: 'The system updated yesterday failed.', pattern: 'S + V', type: 'simple', tense: '一般过去时', voice: '主动语态', core: true },
  { group: 'negative', text: 'The report updated last week is useful.', pattern: 'S + V + C', type: 'simple', tense: '一般现在时', voice: '系表结构', core: true },
  { group: 'negative', text: 'The configuration updated by the team is valid.', pattern: '结构待确认', type: 'unparsed', core: false },
  { group: 'negative', text: 'The report written by the engineer is useful.', pattern: '结构待确认', type: 'unparsed', core: false },
  { group: 'negative', text: 'The error caused by the update was small.', pattern: '结构待确认', type: 'unparsed', core: false },
  { group: 'negative', text: 'The server broken by the update was restarted.', pattern: '结构待确认', type: 'unparsed', core: false },
  { group: 'negative', text: 'The data stored in the cache is encrypted.', pattern: '结构待确认', type: 'unparsed', core: false },
  { group: 'negative', text: 'The token issued by the server expired.', pattern: '结构待确认', type: 'unparsed', core: false },
  { group: 'negative', text: 'The team worked on the project.', pattern: 'S + V', type: 'simple', tense: '一般过去时', voice: '主动语态', core: true, coreSubject: 'The team', corePredicate: 'worked' },
  // Nested / object relative clauses
  { group: 'negative', text: 'The updated report that the team wrote is useful.', pattern: 'S + V + C', type: '定语从句', tense: '一般现在时', voice: '系表结构', core: true, coreSubject: 'The updated report', corePredicate: 'is' },
  { group: 'negative', text: 'The rejected request that the team reviewed was important.', pattern: 'S + V + C', type: '定语从句', tense: '一般过去时', voice: '系表结构', core: true, coreSubject: 'The rejected request', corePredicate: 'was' },
  { group: 'negative', text: 'The team that fixed the server is happy.', pattern: 'S + V + C', type: '定语从句', tense: '一般现在时', voice: '系表结构', core: true, coreSubject: 'The team', corePredicate: 'is' },
  { group: 'negative', text: 'The certificate which we renewed is valid.', pattern: 'S + V + C', type: '定语从句', tense: '一般现在时', voice: '系表结构', core: true, coreSubject: 'The certificate', corePredicate: 'is' },
  { group: 'negative', text: 'The book that the student wrote is useful.', pattern: 'S + V + C', type: '定语从句', tense: '一般现在时', voice: '系表结构', core: true, coreSubject: 'The book', corePredicate: 'is' },
  { group: 'negative', text: 'The engineer who fixed the server was happy.', pattern: 'S + V + C', type: '定语从句', tense: '一般过去时', voice: '系表结构', core: true, coreSubject: 'The engineer', corePredicate: 'was' },
  { group: 'negative', text: 'The person who left was right.', pattern: 'S + V + C', type: '定语从句', tense: '一般过去时', voice: '系表结构', core: true, coreSubject: 'The person', corePredicate: 'was' },
  { group: 'negative', text: 'I know that the person who left was right.', pattern: '结构待确认', type: 'unparsed', core: false },
  { group: 'negative', text: 'The report that the engineer who fixed the server wrote is useful.', pattern: '结构待确认', type: 'unparsed', core: false },
  { group: 'negative', text: 'The engineer who we hired fixed the server.', pattern: '结构待确认', type: 'unparsed', core: false },
  { group: 'negative', text: 'The person who the team hired left.', pattern: '结构待确认', type: 'unparsed', core: false },
  // whether clauses: sentence-initial subject clause must stay conservative; object clause stays parsed
  { group: 'negative', text: 'Whether the system works matters.', pattern: '结构待确认', type: 'unparsed', core: false },
  { group: 'negative', text: 'Whether he will come is unknown.', pattern: '结构待确认', type: 'unparsed', core: false },
  { group: 'negative', text: 'Whether we should update the system is unclear.', pattern: '结构待确认', type: 'unparsed', core: false },
  { group: 'negative', text: 'Whether the certificate is valid depends on the server.', pattern: '结构待确认', type: 'unparsed', core: false },
  { group: 'negative', text: 'Whether the system works is unclear.', pattern: '结构待确认', type: 'unparsed', core: false },
  { group: 'negative', text: 'I wonder whether the system works.', pattern: 'S + V + O', type: '宾语从句', tense: '一般现在时', voice: '主动语态', core: true, coreSubject: 'I', corePredicate: 'wonder' },

  // --- C5W2 negative fixtures: nested/reduced relative clauses ---
  // Zero relative pronoun in subject position must stay conservative instead of parsing as simple S+V(+O).
  { group: 'negative', text: 'The report the engineer wrote is useful.', pattern: '结构待确认', type: 'unparsed', core: false },
  { group: 'negative', text: 'The token the server issued expired.', pattern: '结构待确认', type: 'unparsed', core: false },
  { group: 'negative', text: 'The cache the client cleared was invalid.', pattern: '结构待确认', type: 'unparsed', core: false },
  { group: 'negative', text: 'The server the team restarted crashed.', pattern: '结构待确认', type: 'unparsed', core: false },
  { group: 'negative', text: 'The person the manager hired left.', pattern: '结构待确认', type: 'unparsed', core: false },
  { group: 'negative', text: 'The system the team deployed failed.', pattern: '结构待确认', type: 'unparsed', core: false },
  { group: 'negative', text: 'The request the client sent failed.', pattern: '结构待确认', type: 'unparsed', core: false },
  // Reduced relatives with unknown -ed participle must not be mistaken for the main predicate.
  { group: 'negative', text: 'The bug found by the engineer was fixed.', pattern: '结构待确认', type: 'unparsed', core: false },
  { group: 'negative', text: 'The system updated by the team works.', pattern: '结构待确认', type: 'unparsed', core: false },
  { group: 'negative', text: 'The bug found yesterday was fixed.', pattern: 'S + V · 疑似被动', type: 'simple', tense: '一般过去时', voice: '疑似被动语态', core: true, coreSubject: 'The bug found', corePredicate: 'was fixed' },

  // --- C5W2 negative fixtures: participial adjectives and passive -ed forms ---
  { group: 'negative', text: 'The corrupted file was deleted.', pattern: 'S + V · 疑似被动', type: 'simple', tense: '一般过去时', voice: '疑似被动语态', core: true, coreSubject: 'The corrupted file', corePredicate: 'was deleted' },
  { group: 'negative', text: 'The corrupted file was removed.', pattern: 'S + V · 疑似被动', type: 'simple', tense: '一般过去时', voice: '疑似被动语态', core: true, coreSubject: 'The corrupted file', corePredicate: 'was removed' },
  { group: 'negative', text: 'The damaged file was restored.', pattern: 'S + V · 疑似被动', type: 'simple', tense: '一般过去时', voice: '疑似被动语态', core: true, coreSubject: 'The damaged file', corePredicate: 'was restored' },
  { group: 'negative', text: 'The deleted record was restored.', pattern: 'S + V · 疑似被动', type: 'simple', tense: '一般过去时', voice: '疑似被动语态', core: true, coreSubject: 'The deleted record', corePredicate: 'was restored' },
  { group: 'negative', text: 'The hidden file was removed.', pattern: 'S + V · 疑似被动', type: 'simple', tense: '一般过去时', voice: '疑似被动语态', core: true, coreSubject: 'The hidden file', corePredicate: 'was removed' },
  { group: 'negative', text: 'The supported feature was removed.', pattern: 'S + V · 疑似被动', type: 'simple', tense: '一般过去时', voice: '疑似被动语态', core: true, coreSubject: 'The supported feature', corePredicate: 'was removed' },
  { group: 'negative', text: 'The restricted account was disabled.', pattern: 'S + V · 疑似被动', type: 'simple', tense: '一般过去时', voice: '疑似被动语态', core: true, coreSubject: 'The restricted account', corePredicate: 'was disabled' },
  { group: 'negative', text: 'The translated text was saved.', pattern: 'S + V · 疑似被动', type: 'simple', tense: '一般过去时', voice: '疑似被动语态', core: true, coreSubject: 'The translated text', corePredicate: 'was saved' },
  { group: 'negative', text: 'The locked file was removed.', pattern: 'S + V · 疑似被动', type: 'simple', tense: '一般过去时', voice: '疑似被动语态', core: true, coreSubject: 'The locked file', corePredicate: 'was removed' },
  { group: 'negative', text: 'The encrypted data was leaked.', pattern: 'S + V · 疑似被动', type: 'simple', tense: '一般过去时', voice: '疑似被动语态', core: true, coreSubject: 'The encrypted data', corePredicate: 'was leaked' },
  { group: 'negative', text: 'The installed package was removed.', pattern: 'S + V · 疑似被动', type: 'simple', tense: '一般过去时', voice: '疑似被动语态', core: true, coreSubject: 'The installed package', corePredicate: 'was removed' },
  { group: 'negative', text: 'The compressed file was uploaded.', pattern: 'S + V · 疑似被动', type: 'simple', tense: '一般过去时', voice: '疑似被动语态', core: true, coreSubject: 'The compressed file', corePredicate: 'was uploaded' },
  { group: 'negative', text: 'The disabled feature was removed.', pattern: 'S + V · 疑似被动', type: 'simple', tense: '一般过去时', voice: '疑似被动语态', core: true, coreSubject: 'The disabled feature', corePredicate: 'was removed' },
  { group: 'negative', text: 'The selected option was removed.', pattern: 'S + V · 疑似被动', type: 'simple', tense: '一般过去时', voice: '疑似被动语态', core: true, coreSubject: 'The selected option', corePredicate: 'was removed' },
  { group: 'negative', text: 'The rejected patch was removed.', pattern: 'S + V · 疑似被动', type: 'simple', tense: '一般过去时', voice: '疑似被动语态', core: true, coreSubject: 'The rejected patch', corePredicate: 'was removed' },

  // --- C5W2 negative fixtures: -ly words that are adjectives/nouns, not adverbs ---
  { group: 'negative', text: 'The costly update failed.', pattern: 'S + V', type: 'simple', tense: '一般过去时', voice: '主动语态', core: true, coreSubject: 'The costly update', corePredicate: 'failed' },
  { group: 'negative', text: 'The costly mistake caused the outage.', pattern: 'S + V + O', type: 'simple', tense: '一般过去时', voice: '主动语态', core: true, coreSubject: 'The costly mistake', corePredicate: 'caused' },
  { group: 'negative', text: 'The weekly report is useful.', pattern: 'S + V + C', type: 'simple', tense: '一般现在时', voice: '系表结构', core: true, coreSubject: 'The weekly report', corePredicate: 'is' },
  { group: 'negative', text: 'The daily backup completed.', pattern: 'S + V', type: 'simple', tense: '一般过去时', voice: '主动语态', core: true, coreSubject: 'The daily backup', corePredicate: 'completed' },
  { group: 'negative', text: 'The friendly engineer helped us.', pattern: 'S + V + O', type: 'simple', tense: '一般过去时', voice: '主动语态', core: true, coreSubject: 'The friendly engineer', corePredicate: 'helped' },
  { group: 'negative', text: 'The lonely engineer left.', pattern: 'S + V', type: 'simple', tense: '一般过去时', voice: '主动语态', core: true, coreSubject: 'The lonely engineer', corePredicate: 'left' },
  { group: 'negative', text: 'The likely cause is a memory leak.', pattern: 'S + V + C', type: 'simple', tense: '一般现在时', voice: '系表结构', core: true, coreSubject: 'The likely cause', corePredicate: 'is' },
  { group: 'negative', text: 'The family uses the system.', pattern: 'S + V + O', type: 'simple', tense: '一般现在时', voice: '主动语态', core: true, coreSubject: 'The family', corePredicate: 'uses' },
  { group: 'negative', text: 'The reply arrived quickly.', pattern: 'S + V', type: 'simple', tense: '一般过去时', voice: '主动语态', core: true, coreSubject: 'The reply', corePredicate: 'arrived' },
  { group: 'negative', text: 'The timely reply arrived.', pattern: 'S + V', type: 'simple', tense: '一般过去时', voice: '主动语态', core: true, coreSubject: 'The timely reply', corePredicate: 'arrived' },

  // --- C5W2 negative fixtures: suffix-heuristic noun/verb ambiguity (-tion/-ment/-able/-ness) ---
  { group: 'negative', text: 'The team will question the report.', pattern: 'S + V + O', type: 'simple', tense: '一般将来时', voice: '主动语态', core: true, coreSubject: 'The team', corePredicate: 'will question' },
  { group: 'negative', text: 'The team will mention the issue.', pattern: 'S + V + O', type: 'simple', tense: '一般将来时', voice: '主动语态', core: true, coreSubject: 'The team', corePredicate: 'will mention' },
  { group: 'negative', text: 'The team will document the process.', pattern: 'S + V + O', type: 'simple', tense: '一般将来时', voice: '主动语态', core: true, coreSubject: 'The team', corePredicate: 'will document' },
  { group: 'negative', text: 'The engineer can implement the plan.', pattern: 'S + V + O', type: 'simple', tense: '情态动词', voice: '主动语态', core: true, coreSubject: 'The engineer', corePredicate: 'can implement' },
  { group: 'negative', text: 'The manager will position the team.', pattern: 'S + V + O', type: 'simple', tense: '一般将来时', voice: '主动语态', core: true, coreSubject: 'The manager', corePredicate: 'will position' },
  { group: 'negative', text: 'The team will comment on the change.', pattern: 'S + V', type: 'simple', tense: '一般将来时', voice: '主动语态', core: true, coreSubject: 'The team', corePredicate: 'will comment' },
  { group: 'negative', text: 'The system functions well.', pattern: 'S + V', type: 'simple', tense: '一般现在时', voice: '主动语态', core: true, coreSubject: 'The system', corePredicate: 'functions' },
  { group: 'negative', text: 'The system can enable the feature.', pattern: 'S + V + O', type: 'simple', tense: '情态动词', voice: '主动语态', core: true, coreSubject: 'The system', corePredicate: 'can enable' },
  { group: 'negative', text: 'The team will disable the old feature.', pattern: 'S + V + O', type: 'simple', tense: '一般将来时', voice: '主动语态', core: true, coreSubject: 'The team', corePredicate: 'will disable' },
  { group: 'negative', text: 'The team will witness the change.', pattern: 'S + V + O', type: 'simple', tense: '一般将来时', voice: '主动语态', core: true, coreSubject: 'The team', corePredicate: 'will witness' },
  { group: 'negative', text: 'The committed change was reviewed.', pattern: 'S + V · 疑似被动', type: 'simple', tense: '一般过去时', voice: '疑似被动语态', core: true, coreSubject: 'The committed change', corePredicate: 'was reviewed' },
  { group: 'negative', text: 'The committed change passed the test.', pattern: 'S + V + O', type: 'simple', tense: '一般过去时', voice: '主动语态', core: true, coreSubject: 'The committed change', corePredicate: 'passed' },

  // --- C5W2 negative fixtures: whether-object clauses with wider reporting verbs ---
  { group: 'negative', text: 'The team discussed whether the plan works.', pattern: 'S + V + O', type: '宾语从句', tense: '一般过去时', voice: '主动语态', core: true, coreSubject: 'The team', corePredicate: 'discussed' },
  { group: 'negative', text: 'The committee reviewed whether the plan works.', pattern: 'S + V + O', type: '宾语从句', tense: '一般过去时', voice: '主动语态', core: true, coreSubject: 'The committee', corePredicate: 'reviewed' },
  { group: 'negative', text: 'The team verified whether the token is valid.', pattern: 'S + V + O', type: '宾语从句', tense: '一般过去时', voice: '主动语态', core: true, coreSubject: 'The team', corePredicate: 'verified' },
  { group: 'negative', text: 'The engineer mentioned whether the system works.', pattern: 'S + V + O', type: '宾语从句', tense: '一般过去时', voice: '主动语态', core: true, coreSubject: 'The engineer', corePredicate: 'mentioned' },
  { group: 'negative', text: 'The report mentions whether the plan works.', pattern: 'S + V + O', type: '宾语从句', tense: '一般现在时', voice: '主动语态', core: true, coreSubject: 'The report', corePredicate: 'mentions' },
  { group: 'negative', text: 'He asked me whether the server was ready.', pattern: 'S + V + O', type: '宾语从句', tense: '一般过去时', voice: '主动语态', core: true, coreSubject: 'He', corePredicate: 'asked' },
  { group: 'negative', text: 'We asked the engineer whether the system works.', pattern: 'S + V + O', type: '宾语从句', tense: '一般过去时', voice: '主动语态', core: true, coreSubject: 'We', corePredicate: 'asked' },
  { group: 'negative', text: 'The report covers whether the plan works.', pattern: 'S + V + O', type: '宾语从句', tense: '一般现在时', voice: '主动语态', core: true, coreSubject: 'The report', corePredicate: 'covers' }
];

function loadGrammar() {
  const ctx = vm.createContext({ URL, URLSearchParams, Intl, Map, Set, RegExp, Math, Array, Object, String, Number, Boolean });
  for (const file of ['dictionary/database.js', 'shared/grammar.js']) {
    const src = fs.readFileSync(path.join(root, file), 'utf8');
    vm.runInContext(src, ctx, { filename: file });
  }
  return ctx;
}

function evaluateGrammarEval(analyze, cases = grammarEvalCases) {
  let parsed = 0, patternOk = 0, typeOk = 0, tvOk = 0, coreOk = 0, coreExpected = 0, phraseExpected = 0, phraseMatched = 0;
  const failures = [];
  const t0 = performance.now();
  for (const c of cases) {
    const a = analyze(c.text);
    const isParsed = a.pattern !== '结构待确认';
    if (isParsed) parsed++;
    const actualType = a.pattern.startsWith('疑问句') ? 'question' : (a.clause?.type || (isParsed ? 'simple' : 'unparsed'));
    const patternMatch = !c.pattern || a.pattern === c.pattern;
    if (patternMatch) patternOk++;
    const typeMatch = actualType === c.type;
    if (typeMatch) typeOk++;
    const tvMatch = a.tense === c.tense && a.voice === c.voice;
    if (tvMatch) tvOk++;
    let coreMatch = true, coreGot = '';
    if (c.core === true) {
      coreExpected++;
      coreMatch = Boolean(a.core?.subject && a.core?.predicate) &&
        (!c.coreSubject || a.core.subject === c.coreSubject) &&
        (!c.corePredicate || a.core.predicate === c.corePredicate);
      if (coreMatch) coreOk++;
      coreGot = a.core ? `${a.core.subject}/${a.core.predicate}` : 'null';
    } else if (c.core === false) {
      coreMatch = !a.core;
      coreGot = a.core ? `${a.core.subject}/${a.core.predicate}` : 'null';
    }
    let phraseMatch = true, found = [];
    if (c.phrases?.length) {
      phraseExpected += c.phrases.length;
      found = (a.phrases || []).map(p => p.phrase.toLowerCase());
      const matched = c.phrases.filter(expected => found.includes(expected.toLowerCase())).length;
      phraseMatched += matched;
      phraseMatch = matched === c.phrases.length;
    }
    if (!patternMatch || !typeMatch || !tvMatch || !coreMatch || !phraseMatch) {
      const extra = [];
      if (c.pattern && !patternMatch) extra.push(`wantPattern=${c.pattern}`);
      if (!coreMatch) {
        const wantCore = c.core === true
          ? (c.coreSubject || c.corePredicate ? `${c.coreSubject || '*'}/${c.corePredicate || '*'}` : 'true')
          : 'false';
        extra.push(`core=${coreGot}/want=${wantCore}`);
      }
      if (!phraseMatch) extra.push(`phrases=${found.join(',')}/want=${c.phrases.join(',')}`);
      failures.push({
        group: c.group, text: c.text, gotPattern: a.pattern, gotType: actualType, wantType: c.type,
        gotTV: `${a.tense}/${a.voice}`, wantTV: `${c.tense}/${c.voice}`, ...(extra.length ? { extra: extra.join('; ') } : {})
      });
    }
  }
  const elapsedMs = Number((performance.now() - t0).toFixed(2));
  const pct = (n, d) => Number(((n / (d || 1)) * 100).toFixed(1));
  return {
    count: cases.length,
    passed: cases.length - failures.length,
    failed: failures.length,
    parseRate: pct(parsed, cases.length),
    patternAccuracy: pct(patternOk, cases.length),
    typeAccuracy: pct(typeOk, cases.length),
    tenseVoiceAccuracy: pct(tvOk, cases.length),
    coreRate: coreExpected ? pct(coreOk, coreExpected) : 100,
    phraseHitRate: phraseExpected ? pct(phraseMatched, phraseExpected) : 100,
    elapsedMs,
    failures
  };
}

if (require.main === module) {
  const asJson = process.argv.includes('--json');
  const ctx = loadGrammar();
  const report = evaluateGrammarEval(text => ctx.analyzeEnglish(text, new Map()));
  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log('=== Grammar Eval ===');
    console.log(`cases=${report.count} pass=${report.passed} fail=${report.failed} parseRate=${report.parseRate}% patternAcc=${report.patternAccuracy}% typeAcc=${report.typeAccuracy}% tenseVoiceAcc=${report.tenseVoiceAccuracy}% coreRate=${report.coreRate}% phraseHit=${report.phraseHitRate}% time=${report.elapsedMs}ms`);
    if (report.failures.length) {
      console.log(`failures (${report.failures.length}):`);
      for (const f of report.failures) {
        console.log(`  [${f.group}] "${f.text}" -> ${f.gotPattern} (type=${f.gotType}/${f.wantType}, tv=${f.gotTV} vs ${f.wantTV}${f.extra ? ', ' + f.extra : ''})`);
      }
    }
  }
  if (report.failures.length) process.exitCode = 1;
}

module.exports = { grammarEvalCases, evaluateGrammarEval, loadGrammar };
