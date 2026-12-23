# Third-party components

Project source is licensed under Apache-2.0. Dependencies retain their own licenses and notices; package lockfiles identify resolved versions.

| Component | Use | Upstream |
|---|---|---|
| Tauri, wry | Native GUI / WebView | https://github.com/tauri-apps/tauri |
| React, TypeScript, Vite | Workbench | https://github.com/facebook/react |
| lowlight | Syntax tokenization (MIT) | https://github.com/wooorm/lowlight |
| highlight.js | Language definitions (BSD-3-Clause) | https://github.com/highlightjs/highlight.js |
| Tokio, reqwest, rustls | Runtime and network | https://github.com/tokio-rs/tokio |
| SQLite / rusqlite | Durable local events | https://github.com/rusqlite/rusqlite |
| Playwright | Browser worker | https://github.com/microsoft/playwright |
| Node.js | Bundled browser worker runtime | https://github.com/nodejs/node |
| llama.cpp | Separately downloaded inference runtime | https://github.com/ggml-org/llama.cpp |
| windows-rs, windows-capture | Windows automation and capture | https://github.com/microsoft/windows-rs |
| atspi, ashpd, X11 / libei / PipeWire | Linux desktop integration | https://github.com/odilia-app/atspi |

The staging script preserves Playwright dependency licenses and copies the Node distribution LICENSE. Model weights and mmproj files are not included. Their Gemma/upstream and derivative distribution terms apply separately. Consult the exact model repository and Google Gemma terms before redistributing weights.

Codex (Apache-2.0) and DeepSeek Harness (MIT) were architectural references. Claude Code's public repository is a documentation/workflow reference under its commercial terms; its proprietary implementation was not reused.

## lowlight

(The MIT License)

Copyright (c) Titus Wormer <tituswormer@gmail.com>

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
'Software'), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED 'AS IS', WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## highlight.js

BSD 3-Clause License

Copyright (c) 2006, Ivan Sagalaev.
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice, this
  list of conditions and the following disclaimer.

* Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.

* Neither the name of the copyright holder nor the names of its
  contributors may be used to endorse or promote products derived from
  this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
