/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useCallback, useMemo, useRef, ChangeEvent } from 'react';
import { useDropzone } from 'react-dropzone';
import { FileUp, CheckCircle, XCircle, Download, Wrench, Info } from 'lucide-react';
import { Firmware, ChecksumStatus, KNOWN_MAPS, EXPECTED_FIRMWARE_SIZE, TunedFirmwareVersion, arrayBufferToBase64, base64ToArrayBuffer } from './lib/firmware';
import { Segment, PotentialMap } from './lib/core/binary_analysis';
import { MockJ2534, J2534Device } from './lib/core/j2534';
import { parseIntelHex } from './lib/intel_hex';
import { cn } from './lib/utils';

export default function App() {
  const [firmware, setFirmware] = useState<Firmware | null>(null);
  const [originalFirmware, setOriginalFirmware] = useState<Firmware | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [checksumStatus, setChecksumStatus] = useState<ChecksumStatus[]>([]);
  const [error, setError] = useState<string>('');
  const [selectedMap, setSelectedMap] = useState<string>(Object.keys(KNOWN_MAPS)[0]);
  const [modificationPercentage, setModificationPercentage] = useState<string>('5.0');
  const [showSaveModal, setShowSaveModal] = useState<boolean>(false);
  const [saveName, setSaveName] = useState<string>('');
  const [saveDescription, setSaveDescription] = useState<string>('');
  const loadFileInputRef = useRef<HTMLInputElement>(null);

  // J2534 State
  const [j2534Interface] = useState(() => new MockJ2534());
  const [devices, setDevices] = useState<J2534Device[]>([]);
  const [selectedDevice, setSelectedDevice] = useState<string>('');
  const [connectedDeviceId, setConnectedDeviceId] = useState<number | null>(null);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [potentialMaps, setPotentialMaps] = useState<PotentialMap[]>([]);

  const onDrop = useCallback(async (acceptedFiles: File[]) => {
    setError('');
    setFirmware(null);
    setChecksumStatus([]);
    if (acceptedFiles.length > 0) {
      const file = acceptedFiles[0];
      if (file.size !== EXPECTED_FIRMWARE_SIZE) {
        setError(`Warning: Invalid file size. Expected ${EXPECTED_FIRMWARE_SIZE} bytes, got ${file.size}.`);
        // Continue loading anyway, but show a prominent error.
      }
      setFileName(file.name);
      try {
        let arrayBuffer: ArrayBuffer;
        
        if (file.name.toLowerCase().endsWith('.hex')) {
          const text = await file.text();
          const uint8Array = parseIntelHex(text);
          arrayBuffer = uint8Array.buffer;
        } else {
          arrayBuffer = await file.arrayBuffer();
        }

        const fw = new Firmware(arrayBuffer);
        setFirmware(fw);
        setOriginalFirmware(fw.clone()); // Store original firmware
        setChecksumStatus(fw.verifyChecksums());
        setSegments(fw.analyze());
        setPotentialMaps(fw.findPotentialMaps());
      } catch (e) {
        setError(`Failed to process firmware: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({ 
    onDrop, 
    accept: { 
      'application/octet-stream': ['.bin', '.hex'],
      'application/x-binary': ['.bin', '.hex'],
      'application/macbinary': ['.bin', '.hex'],
      'application/x-macbinary': ['.bin', '.hex'],
      'application/x-msdownload': ['.bin', '.hex'],
      'application/bin': ['.bin', '.hex'],
      'text/plain': ['.hex'],
      '': ['.bin', '.hex'] // Fallback for files with no MIME type detected
    }, 
    multiple: false 
  } as any);

  const handleModifyAndDownload = () => {
    if (!firmware) return;
    try {
      const modifiedFirmware = firmware.clone(); // Work on a copy
      const percentage = parseFloat(modificationPercentage);
      if (isNaN(percentage)) {
        setError('Invalid percentage value.');
        return;
      }
      modifiedFirmware.modifyMap(selectedMap, percentage);
      modifiedFirmware.fixChecksums();

      const blob = new Blob([modifiedFirmware.getAsByteArray()], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const originalName = fileName.endsWith('.bin') ? fileName.slice(0, -4) : fileName;
      a.download = `${originalName}_mod.bin`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      // Optional: update the UI with the modified firmware's state
      setFirmware(modifiedFirmware);
      setChecksumStatus(modifiedFirmware.verifyChecksums());

    } catch (e) {
      setError(`Failed to modify firmware: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const handleSaveVersion = () => {
    if (!firmware) {
      setError('No firmware loaded to save.');
      return;
    }
    if (!saveName.trim()) {
      setError('Version name cannot be empty.');
      return;
    }

    try {
      const firmwareData = arrayBufferToBase64(firmware.buffer);
      const savedVersion: TunedFirmwareVersion = {
        name: saveName.trim(),
        description: saveDescription.trim(),
        timestamp: new Date().toISOString(),
        firmwareData,
      };

      const blob = new Blob([JSON.stringify(savedVersion, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${saveName.trim().replace(/[^a-z0-9]/gi, '_')}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setShowSaveModal(false);
      setSaveName('');
      setSaveDescription('');
      setError('');
    } catch (e) {
      setError(`Failed to save version: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const handleLoadVersion = async (event: ChangeEvent<HTMLInputElement>) => {
    setError('');
    setFirmware(null);
    setChecksumStatus([]);
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const savedVersion: TunedFirmwareVersion = JSON.parse(text);

      if (!savedVersion.firmwareData || !savedVersion.name || !savedVersion.timestamp) {
        throw new Error('Invalid saved firmware file format.');
      }

      const arrayBuffer = base64ToArrayBuffer(savedVersion.firmwareData);
      const fw = new Firmware(arrayBuffer);
      setFirmware(fw);
      setOriginalFirmware(fw.clone()); // Store original firmware
      setFileName(`${savedVersion.name}.bin`); // Use saved name for display
      setChecksumStatus(fw.verifyChecksums());
      setError('');
    } catch (e) {
      setError(`Failed to load version: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const handleAutoCorrectChecksums = () => {
    if (!firmware) return;
    try {
      const newStatus = firmware.autoCorrectChecksums();
      setChecksumStatus(newStatus);
      // Also update the original firmware reference if we want to consider this "corrected" state as the new baseline?
      // No, usually we want to keep the original as the upload source.
      // But we should update the UI to show valid checksums.
    } catch (e) {
      setError(`Failed to auto-correct checksums: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const handleRevert = () => {
    if (originalFirmware) {
      setFirmware(originalFirmware.clone()); // Revert to a fresh clone of the original
      setChecksumStatus(originalFirmware.verifyChecksums());
      setError(''); // Clear any previous errors
    }
  };

  const handleScanDevices = async () => {
    setIsScanning(true);
    setError('');
    try {
      const foundDevices = await j2534Interface.PassThruScan();
      setDevices(foundDevices);
      if (foundDevices.length > 0) {
        setSelectedDevice(foundDevices[0].name);
      }
    } catch (e) {
      setError(`Failed to scan for devices: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setIsScanning(false);
    }
  };

  const handleConnectDevice = async () => {
    if (!selectedDevice) return;
    try {
      if (connectedDeviceId) {
        await j2534Interface.PassThruClose(connectedDeviceId);
        setConnectedDeviceId(null);
      } else {
        const id = await j2534Interface.PassThruOpen(selectedDevice);
        setConnectedDeviceId(id);
      }
    } catch (e) {
      setError(`Failed to connect/disconnect: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const allChecksumsValid = useMemo(() => checksumStatus.every(s => s.isValid), [checksumStatus]);

  return (
    <div className="min-h-screen bg-background text-foreground font-sans">
      <main className="container mx-auto p-4 md:p-8">
        <header className="text-center mb-8">
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight text-primary">ECU Supreme Engineering Protocol</h1>
          <p className="text-muted-foreground mt-2">Bosch ME7.5 Firmware Analysis & Tuning Interface</p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-1 space-y-6">
            <div {...getRootProps()} className={cn('p-8 border-2 border-dashed rounded-lg text-center cursor-pointer transition-colors', isDragActive ? 'border-primary bg-accent' : 'border-border hover:border-primary/50')}>
              <input {...getInputProps()} />
              <FileUp className="mx-auto h-12 w-12 text-muted-foreground" />
              <p className="mt-4 text-sm text-muted-foreground">
                {isDragActive ? 'Drop the firmware file here...' : 'Drag & drop a .bin file, or click to select'}
              </p>
              <p className="text-xs text-muted-foreground/50 mt-1">512KB ME7.5 Firmware Binary</p>
            </div>
            <div className="flex flex-col gap-2 mt-4">
              <button
                onClick={() => setShowSaveModal(true)}
                disabled={!firmware}
                className="w-full bg-secondary text-secondary-foreground font-bold py-2 px-4 rounded-md flex items-center justify-center transition-opacity hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Save Current Version
              </button>
              <input
                type="file"
                ref={loadFileInputRef}
                onChange={handleLoadVersion}
                accept=".json"
                className="hidden"
              />
              <button
                onClick={() => loadFileInputRef.current?.click()}
                className="w-full bg-secondary text-secondary-foreground font-bold py-2 px-4 rounded-md flex items-center justify-center transition-opacity hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Load Saved Version
              </button>
            </div>
            {error && (
              <div className="bg-destructive/20 border border-destructive text-destructive-foreground p-4 rounded-lg text-sm">
                <p className="font-bold">Error</p>
                <p>{error}</p>
              </div>
            )}

            {/* J2534 Connection Panel */}
            <div className="bg-card border border-border rounded-lg p-6 space-y-4">
              <h3 className="font-semibold flex items-center"><Wrench className="w-4 h-4 mr-2"/> J2534 Interface</h3>
              <div className="flex gap-2">
                <button 
                  onClick={handleScanDevices} 
                  disabled={isScanning || connectedDeviceId !== null}
                  className="flex-1 bg-secondary text-secondary-foreground text-sm font-medium py-2 px-3 rounded hover:opacity-90 disabled:opacity-50"
                >
                  {isScanning ? 'Scanning...' : 'Scan Devices'}
                </button>
                <button 
                  onClick={handleConnectDevice}
                  disabled={!selectedDevice && !connectedDeviceId}
                  className={cn(
                    "flex-1 text-sm font-medium py-2 px-3 rounded hover:opacity-90 disabled:opacity-50",
                    connectedDeviceId ? "bg-destructive text-destructive-foreground" : "bg-primary text-primary-foreground"
                  )}
                >
                  {connectedDeviceId ? 'Disconnect' : 'Connect'}
                </button>
              </div>
              
              {devices.length > 0 && !connectedDeviceId && (
                <select 
                  value={selectedDevice} 
                  onChange={(e) => setSelectedDevice(e.target.value)}
                  className="w-full bg-input border border-border rounded p-2 text-sm"
                >
                  {devices.map((d, i) => (
                    <option key={i} value={d.name}>{d.name} ({d.vendor})</option>
                  ))}
                </select>
              )}

              {connectedDeviceId && (
                <div className="text-xs font-mono text-green-400 flex items-center">
                  <div className="w-2 h-2 bg-green-400 rounded-full mr-2 animate-pulse"></div>
                  Connected to {selectedDevice} (ID: {connectedDeviceId})
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-2">
            {firmware ? (
              <div className="space-y-8">
                <div>
                  <h2 className="text-xl font-semibold tracking-tight flex items-center"><Info className="w-5 h-5 mr-2"/>Firmware Details</h2>
                  <div className="mt-4 bg-secondary/50 p-4 rounded-lg border border-border font-mono text-sm space-y-2">
                    <p><strong>File:</strong> {fileName}</p>
                    <p><strong>Size:</strong> {firmware.getAsByteArray().length} bytes</p>
                    <div className={cn('flex items-center', allChecksumsValid ? 'text-green-400' : 'text-red-400')}>
                      {allChecksumsValid ? <CheckCircle className="w-4 h-4 mr-2"/> : <XCircle className="w-4 h-4 mr-2"/>}
                      <strong>Checksum Status:</strong> {allChecksumsValid ? 'All Valid' : 'INVALID - Correction Required'}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-semibold tracking-tight">Checksum Validation</h3>
                    <button
                      onClick={handleAutoCorrectChecksums}
                      disabled={allChecksumsValid}
                      className="text-xs bg-primary/10 text-primary hover:bg-primary/20 px-2 py-1 rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Auto-Correct (Heuristic)
                    </button>
                  </div>
                  <div className="mt-2 space-y-2 font-mono text-xs">
                    {checksumStatus.map((status, i) => (
                      <div key={i} className="p-3 bg-secondary/50 rounded-md border border-border">
                        <p className="font-bold">{status.description}</p>
                        <p><strong>Existing:</strong> 0x{status.existingChecksum.toString(16).toUpperCase().padStart(8, '0')}</p>
                        <p><strong>Calculated:</strong> 0x{status.calculatedChecksum.toString(16).toUpperCase().padStart(8, '0')}</p>
                        <p className={cn('font-bold', status.isValid ? 'text-green-400' : 'text-red-400')}>
                          {status.isValid ? 'VALID' : 'INVALID'}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {segments.length > 0 && (
                  <div>
                    <h3 className="text-lg font-semibold tracking-tight">Binary Analysis</h3>
                    <div className="mt-2 p-4 bg-secondary/50 rounded-lg border border-border">
                      <h4 className="text-sm font-semibold mb-2">Detected Segments (Entropy Analysis)</h4>
                      <div className="flex h-8 w-full rounded overflow-hidden">
                        {segments.map((seg, i) => (
                          <div 
                            key={i} 
                            style={{ width: `${((seg.end - seg.start) / EXPECTED_FIRMWARE_SIZE) * 100}%` }}
                            className={cn(
                              "h-full border-r border-background/20 last:border-0",
                              seg.type === 'code' ? 'bg-blue-500' : 
                              seg.type === 'data' ? 'bg-green-500' : 
                              seg.type === 'padding' ? 'bg-gray-700' : 'bg-yellow-500'
                            )}
                            title={`${seg.type.toUpperCase()}: 0x${seg.start.toString(16)} - 0x${seg.end.toString(16)}`}
                          />
                        ))}
                      </div>
                      <div className="flex gap-4 mt-2 text-xs text-muted-foreground">
                        <div className="flex items-center"><div className="w-3 h-3 bg-blue-500 mr-1 rounded-sm"></div> Code</div>
                        <div className="flex items-center"><div className="w-3 h-3 bg-green-500 mr-1 rounded-sm"></div> Data</div>
                        <div className="flex items-center"><div className="w-3 h-3 bg-gray-700 mr-1 rounded-sm"></div> Padding</div>
                      </div>
                    </div>
                    
                    {potentialMaps.length > 0 && (
                      <div className="mt-4 p-4 bg-secondary/50 rounded-lg border border-border">
                        <h4 className="text-sm font-semibold mb-2">Potential Maps Detected</h4>
                        <div className="space-y-1 max-h-40 overflow-y-auto font-mono text-xs">
                          {potentialMaps.map((map, i) => (
                            <div key={i} className="flex justify-between p-2 bg-background/50 rounded hover:bg-background transition-colors">
                              <span>0x{map.address.toString(16).toUpperCase().padStart(6, '0')}</span>
                              <span className="text-muted-foreground">{map.rows}x{map.cols} {map.type}</span>
                              <span className="text-green-400">{(map.confidence * 100).toFixed(0)}% Conf.</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
                
                <div>
                  <h2 className="text-xl font-semibold tracking-tight flex items-center"><Wrench className="w-5 h-5 mr-2"/>Calibration Module</h2>
                  <div className="mt-4 bg-secondary/50 p-4 rounded-lg border border-border space-y-4">
                    <div>
                      <label htmlFor="map-select" className="block text-sm font-medium text-muted-foreground mb-1">Target Map</label>
                      <select 
                        id="map-select"
                        value={selectedMap}
                        onChange={e => setSelectedMap(e.target.value)}
                        className="w-full bg-input border border-border rounded-md p-2 font-mono text-foreground focus:ring-2 focus:ring-ring focus:outline-none"
                      >
                        {Object.entries(KNOWN_MAPS).map(([key, value]) => {
                          const isModified = firmware && originalFirmware && !firmware.compareMap(key, originalFirmware);
                          return (
                            <option key={key} value={key}>
                              {key} - {value.description} {isModified ? ' (Modified)' : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="percentage" className="block text-sm font-medium text-muted-foreground mb-1">Modification (%)</label>
                      <input 
                        type="number"
                        id="percentage"
                        value={modificationPercentage}
                        onChange={e => setModificationPercentage(e.target.value)}
                        step="0.1"
                        className="w-full bg-input border border-border rounded-md p-2 font-mono text-foreground focus:ring-2 focus:ring-ring focus:outline-none"
                        placeholder="e.g., 5.0 or -2.5"
                      />
                    </div>
                    <div className="flex flex-col md:flex-row gap-2">
                      <button 
                        onClick={handleRevert}
                        disabled={!firmware || !originalFirmware || firmware.compareMap(Object.keys(KNOWN_MAPS)[0], originalFirmware)}
                        className="w-full md:w-1/2 bg-secondary text-secondary-foreground font-bold py-2 px-4 rounded-md flex items-center justify-center transition-opacity hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        Revert to Original
                      </button>
                      <button 
                        onClick={handleModifyAndDownload}
                        className="w-full md:w-1/2 bg-primary text-primary-foreground font-bold py-2 px-4 rounded-md flex items-center justify-center transition-opacity hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <Download className="w-4 h-4 mr-2" />
                        Apply Modification & Download
                      </button>
                    </div>
                  </div>
                </div>

              </div>
            ) : (
              <div className="text-center py-16 border-2 border-dashed border-border rounded-lg">
                <p className="text-muted-foreground">Upload a firmware file to begin analysis.</p>
              </div>
            )}
          </div>
        </div>
      </main>

      {showSaveModal && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50">
          <div className="bg-card p-6 rounded-lg shadow-lg w-full max-w-md border border-border">
            <h2 className="text-xl font-bold mb-4">Save Firmware Version</h2>
            <div className="space-y-4">
              <div>
                <label htmlFor="save-name" className="block text-sm font-medium text-muted-foreground mb-1">Version Name</label>
                <input
                  type="text"
                  id="save-name"
                  value={saveName}
                  onChange={e => setSaveName(e.target.value)}
                  className="w-full bg-input border border-border rounded-md p-2 text-foreground focus:ring-2 focus:ring-ring focus:outline-none"
                  placeholder="e.g., Stage 1 Tune v1.0"
                />
              </div>
              <div>
                <label htmlFor="save-description" className="block text-sm font-medium text-muted-foreground mb-1">Description</label>
                <textarea
                  id="save-description"
                  value={saveDescription}
                  onChange={e => setSaveDescription(e.target.value)}
                  rows={3}
                  className="w-full bg-input border border-border rounded-md p-2 text-foreground focus:ring-2 focus:ring-ring focus:outline-none"
                  placeholder="Notes about this version (e.g., Increased boost, adjusted timing)"
                ></textarea>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setShowSaveModal(false)}
                  className="bg-secondary text-secondary-foreground font-bold py-2 px-4 rounded-md transition-opacity hover:opacity-90"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveVersion}
                  disabled={!saveName.trim()}
                  className="bg-primary text-primary-foreground font-bold py-2 px-4 rounded-md transition-opacity hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
