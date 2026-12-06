const pdfExt = require("@antora/pdf-extension");

// The pin recorded in ADR-013 is lifted by the Antora 3.2 adoption
// (openspec/changes/antora-3-2-upgrade): @antora/assembler and
// @antora/pdf-extension move to 1.0.1, which read
// `contentCatalog.publishableFamilies` — a property that exists only in Antora
// 3.2+, so the pair and Antora moved together.

module.exports.register = (context, extConfig) => {
  // Merge config_files from the playbook extension entry into context.config
  // so the assembler's configure.js can find configFiles.
  const files = extConfig?.config?.configFiles;
  if (files) {
    context.config = Object.assign(context.config || {}, {
      configFiles: files,
    });
  }
  return pdfExt.register.call(context, context);
};
