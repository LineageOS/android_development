const { spawn, execSync } = require('child_process');
const net = require('net');

const RED = '\x1b[31m';
const GREEN = '\x1b[32m';
const RESET = '\x1b[0m';

function log(msg) {
  console.log(`${GREEN}[E2E Runner] ${msg}${RESET}`);
}

function error(msg) {
  console.error(`${RED}[E2E Runner] ${msg}${RESET}`);
}

async function checkPort(port, timeout = 120000) {
  log(`Checking port ${port}...`);
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      await new Promise((resolve, reject) => {
        const socket = new net.Socket();
        socket.setTimeout(200);
        socket.on('connect', () => {
          socket.destroy();
          resolve();
        });
        socket.on('timeout', () => {
          socket.destroy();
          reject(new Error('timeout'));
        });
        socket.on('error', (err) => {
          socket.destroy();
          reject(err);
        });
        socket.connect(port, 'localhost');
      });
      log(`Port ${port} is ready!`);
      return true;
    } catch (e) {
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  throw new Error(`Timeout waiting for port ${port}`);
}

async function checkUrl(url, timeout = 120000) {
  log(`Checking URL ${url}...`);
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      execSync(`curl -s -f -o /dev/null --max-time 1 ${url}`);
      log(`URL ${url} is ready!`);
      return true;
    } catch (e) {
      await new Promise(r => setTimeout(r, 1000));
    }
  }
  throw new Error(`Timeout waiting for URL ${url}`);
}

function executeJasmine(specsToRun) {
  return new Promise((resolve) => {
    const child = spawn('npx', ['jasmine', specsToRun], { stdio: ['inherit', 'pipe', 'inherit'], shell: true });
    let buffer = '';
    child.stdout.on('data', (data) => {
      process.stdout.write(data);
      buffer += data.toString();
    });
    child.on('close', (code) => {
      if (code === 0) resolve({ success: true });
      else resolve({ success: false, output: buffer });
    });
  });
}

function getFailedSpecFiles(output) {
  const regex = /dist\/e2e_test\/[a-zA-Z0-9_-]+_test\.js/g;
  const matches = output.match(regex) || [];
  return [...new Set(matches)];
}

async function run() {
  const args = process.argv.slice(2);
  let retries = 0;
  const retriesIndex = args.indexOf('--retries');
  if (retriesIndex !== -1 && retriesIndex < args.length - 1) {
    retries = parseInt(args[retriesIndex + 1], 10);
  }

  const processes = [];

  const cleanup = () => {
    log('Stopping all processes...');
    processes.forEach((p) => {
      try {
        process.kill(-p.pid);
      } catch (err) {
        // Process group might already have safely exited
      }
    });
  };

  process.on('SIGINT', () => {
    cleanup();
    process.exit(1);
  });

  process.on('exit', cleanup);

  try {
    // 1. Install chromedriver (sync)
    log('Installing chromedriver...');
    execSync('npm run install:chromedriver', { stdio: 'inherit' });

    // 2. Build E2E tests (sync)
    log('Cleaning up E2E test output directories...');
    execSync('rm -rf dist/e2e_test && npx tsc -p ./src/test/e2e', { stdio: 'inherit' });

    // 3. Start Remote Tool Mock (async)
    log('Starting Remote Tool Mock (port 8081)...');
    const mock = spawn('npx', ['ng', 'serve', 'remote-tool-mock'], { stdio: 'inherit', shell: true, detached: true });
    processes.push(mock);

    // 4. Start Angular App (async)
    log('Starting Angular App (port 8080, remote tool proxy: 8080/mock)...');
    const app = spawn('npx', ['ng', 'serve', 'winscope'], { stdio: 'inherit', shell: true, detached: true });
    processes.push(app);

    // 5. Wait for ports
    log('Waiting for services to be ready...');
    await Promise.all([
      checkPort(8080),
      checkPort(8081),
      checkUrl('http://localhost:8081/index.html'),
      checkUrl('http://localhost:8080/index.html'),
      checkUrl('http://localhost:8080/mock/index.html'),
    ]);
    log('Services are ready!');

    // 6. Build tests
    log('building tests...');
    execSync('npx tsc -p src/test/e2e/tsconfig.json', { stdio: 'inherit' });

    // 7. Run Protractor
    let currentSpecs = 'dist/e2e_test/*_test.js';
    for (let i = 0; i <= retries; i++) {
      log(`Running E2E tests (Attempt ${i + 1}/${retries + 1})...`);
      const result = await executeJasmine(currentSpecs);
      if (result.success) {
        log('E2E Tests Passed! 🎉');
        process.exit(0);
      }

      const failed = getFailedSpecFiles(result.output);
      if (failed.length === 0) {
        error('E2E Tests Failed globally! 💥 (Unable to parse flaky specs manifest)');
        process.exit(1);
      }

      log(`Retrying flaky spec manifests iteratively: ${failed.join(', ')}`);
      currentSpecs = failed.join(' ');
    }
    error('E2E Tests Failed iteratively after max limits! 💥');
    process.exit(1);

  } catch (e) {
    error(`Error: ${e.message}`);
    process.exit(1);
  }
}

run();
