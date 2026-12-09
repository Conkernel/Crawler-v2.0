const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const output = path.join(root, '.amplify-hosting');
const compute = path.join(output, 'compute', 'default');

fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(path.join(output, 'static'), { recursive: true });
fs.mkdirSync(compute, { recursive: true });

for (const file of ['server.js', 'package.json']) {
    fs.copyFileSync(path.join(root, file), path.join(compute, file));
}
fs.cpSync(path.join(root, 'node_modules'), path.join(compute, 'node_modules'), { recursive: true });
fs.cpSync(path.join(root, 'public'), path.join(output, 'static'), { recursive: true });
fs.cpSync(path.join(root, 'public'), path.join(compute, 'public'), { recursive: true });
fs.copyFileSync(path.join(root, 'deploy-manifest.json'), path.join(output, 'deploy-manifest.json'));

console.log('Amplify Hosting bundle created in .amplify-hosting/');
