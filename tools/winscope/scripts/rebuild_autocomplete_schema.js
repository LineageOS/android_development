const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const traceProcessorPath = 'trace_processor';
const outputPath = path.join(__dirname, '../configs/autocomplete_schema.json');

const traceFilePath = process.argv[2];
if (!traceFilePath) {
  console.error('Usage: node rebuild_autocomplete_schema.js <trace_file_path>');
  process.exit(1);
}

console.log(`Loading trace from ${traceFilePath}...`);

const query = `INCLUDE PERFETTO MODULE android.input;
INCLUDE PERFETTO MODULE android.winscope.inputmethod;
INCLUDE PERFETTO MODULE android.winscope.rect;
INCLUDE PERFETTO MODULE android.winscope.surfaceflinger;
INCLUDE PERFETTO MODULE android.winscope.transitions;
INCLUDE PERFETTO MODULE android.winscope.viewcapture;
INCLUDE PERFETTO MODULE android.winscope.windowmanager;

SELECT m.name as table_name, p.name as column_name FROM sqlite_master m JOIN pragma_table_info(m.name) p WHERE m.type IN ('table', 'view') ORDER BY m.name;
`;

const tempQueryPath = path.join(__dirname, 'temp_query.sql');
fs.writeFileSync(tempQueryPath, query);

try {
  execSync('command -v trace_processor');
} catch (e) {
  console.error('Error: trace_processor is not available in PATH.');
  if (fs.existsSync(tempQueryPath)) {
    fs.unlinkSync(tempQueryPath);
  }
  process.exit(1);
}

try {
  const output = execSync(`"${traceProcessorPath}" -q "${tempQueryPath}" "${traceFilePath}"`, {
    encoding: 'utf-8',
    env: { ...process.env, PAGER: 'cat' }
  });

  console.log('Parsing schema...');
  const lines = output.split('\n');
  const schema = {};

  for (const line of lines) {
    if (!line.trim() || line.startsWith('"table_name"') || line.startsWith('table_name') || line.startsWith('Loading trace') || line.startsWith('Query executed') || line.startsWith('Type \'q\'') || line.startsWith('---') || line.startsWith('column')) {
      continue;
    }
    const match = line.match(/"?([^",]+)"?,"?([^",]+)"?/);
    if (match) {
      const tableName = match[1];
      const columnName = match[2];
      if (!schema[tableName]) {
        schema[tableName] = [];
      }
      schema[tableName].push(columnName);
    }
  }

  console.log(`Writing schema to ${outputPath}...`);
  fs.writeFileSync(outputPath, JSON.stringify(schema, null, 2));
  console.log('Schema file generated successfully!');

} catch (error) {
  console.error('Failed to run trace_processor:', error.message);
  process.exit(1);
} finally {
  if (fs.existsSync(tempQueryPath)) {
    fs.unlinkSync(tempQueryPath);
  }
}
