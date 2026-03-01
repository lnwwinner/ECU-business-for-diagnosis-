/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface Segment {
    start: number;
    end: number;
    type: 'code' | 'data' | 'padding' | 'unknown';
    entropy: number;
}

export interface PotentialMap {
    address: number;
    confidence: number;
    rows: number;
    cols: number;
    type: '1D' | '2D';
    description?: string;
}

// Calculate Shannon entropy for a byte array
function calculateEntropy(data: Uint8Array): number {
    const frequencies = new Array(256).fill(0);
    for (const byte of data) {
        frequencies[byte]++;
    }

    const len = data.length;
    let entropy = 0;
    for (const count of frequencies) {
        if (count > 0) {
            const p = count / len;
            entropy -= p * Math.log2(p);
        }
    }
    return entropy;
}

export function analyzeSegments(buffer: ArrayBuffer): Segment[] {
    const data = new Uint8Array(buffer);
    const segments: Segment[] = [];
    const blockSize = 1024; // Analyze in 1KB blocks
    
    let currentType: Segment['type'] = 'unknown';
    let segmentStart = 0;
    let currentEntropySum = 0;
    let blockCount = 0;

    for (let i = 0; i < data.length; i += blockSize) {
        const end = Math.min(i + blockSize, data.length);
        const block = data.slice(i, end);
        const entropy = calculateEntropy(block);
        
        let type: Segment['type'] = 'unknown';

        // Heuristic classification based on entropy
        if (entropy < 0.5) {
            type = 'padding'; // Very low entropy (likely all 00s or FFs)
        } else if (entropy > 6.0) {
            type = 'code'; // High entropy (compressed data or machine code)
        } else {
            type = 'data'; // Moderate entropy (tables, strings, etc.)
        }

        if (type !== currentType && i > 0) {
            segments.push({
                start: segmentStart,
                end: i,
                type: currentType,
                entropy: currentEntropySum / blockCount
            });
            segmentStart = i;
            currentEntropySum = 0;
            blockCount = 0;
        }

        currentType = type;
        currentEntropySum += entropy;
        blockCount++;
    }

    // Push the last segment
    segments.push({
        start: segmentStart,
        end: data.length,
        type: currentType,
        entropy: currentEntropySum / blockCount
    });

    return segments;
}

export function findHeuristicMaps(buffer: ArrayBuffer): PotentialMap[] {
    const data = new Uint8Array(buffer);
    const view = new DataView(buffer);
    const maps: PotentialMap[] = [];

    // Bosch ME7.5 Heuristics
    // Looking for axis descriptors or characteristic patterns
    // This is a simplified example. Real detection requires complex pattern matching.

    // 1. Look for potential 16x16 maps (256 bytes)
    // Often aligned to 2 or 4 bytes.
    // Heuristic: Low variance in high bytes (if 16-bit), smooth gradients.

    // 2. Look for specific known signatures (e.g., KFMIOP signature if not at standard address)
    // For this example, we'll scan for a generic "axis-like" pattern:
    // A sequence of increasing values (monotonic) which might be an axis.
    
    // Scan for potential 8-bit axes (e.g., RPM or Load)
    // Sequence of 8-16 bytes, strictly increasing.
    
    for (let i = 0x10000; i < data.length - 256; i += 2) {
        // Very basic check for a potential 16x12 map (like KFMIOP)
        // 16 * 12 * 2 bytes = 384 bytes
        // We check for "smoothness" to filter out code.
        
        // This is a placeholder for a real heuristic engine.
        // In a real implementation, we would look for:
        // - Reference to axis data
        // - Map dimensions headers
    }

    return maps;
}

export interface ChecksumBlockDefinition {
    start: number;
    end: number;
    checksumAddress: number;
    currentValue: number;
    calculatedValue: number;
}

export function findChecksumStructs(buffer: ArrayBuffer): ChecksumBlockDefinition[] {
    const view = new DataView(buffer);
    const blocks: ChecksumBlockDefinition[] = [];
    
    // Heuristic: Scan for potential checksum tables or pointers
    // In many ME7.x, there are tables defining checksum ranges.
    // For this demo, we will look for the standard 512KB blocks if they are not at the expected location,
    // or simply return the standard blocks validated against the buffer size.

    // A real heuristic would look for the "RSA signature" block or specific 
    // sequence of bytes that define the monitoring ranges.
    
    // For now, we will return a set of blocks derived from the detected DATA segments
    // assuming they might need checksumming, but we won't know where to write the result
    // without a specific table. 
    
    // So, we will implement a "Pattern Match" for the standard checksum locations
    // to see if they look like valid checksums (high entropy 4 bytes surrounded by data).
    
    const candidates = [0x4FE00, 0x5FE00]; // Standard locations
    
    candidates.forEach(addr => {
        if (addr + 4 <= view.byteLength) {
            // Check if it looks like a checksum (not 00 00 00 00 and not FF FF FF FF)
            const val = view.getUint32(addr, false); // Big endian
            if (val !== 0 && val !== 0xFFFFFFFF) {
                // It's a candidate. Now we need to guess the range.
                // Usually it covers the previous 64KB block (0xX0000 - 0xXFDFF)
                const blockStart = (addr & 0xF0000);
                const blockEnd = addr - 1; // Up to the checksum byte? No, usually slightly before.
                
                // ME7.5 standard: 0x10000-0x1FFFF -> Cks at 0x1FE00? No.
                // Let's stick to the known logic but return it as a "Detected" block.
                
                blocks.push({
                    start: blockStart,
                    end: addr - 1, // Simplified
                    checksumAddress: addr,
                    currentValue: val,
                    calculatedValue: 0 // To be calculated later
                });
            }
        }
    });

    return blocks;
}
