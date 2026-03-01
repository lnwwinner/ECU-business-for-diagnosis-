/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// ========================================================
// STAGE 1 — SYSTEM DECLARATION (TypeScript Port)
// ========================================================
export const TARGET_ECU = "Bosch ME7.5";
export const ARCHITECTURE = "Infineon C167";
export const EXPECTED_FIRMWARE_SIZE = 524288; // 512KB

// ========================================================
// MAP & CHECKSUM DEFINITIONS
// ========================================================

export interface MapDefinition {
    address: number;
    rows: number;
    cols: number;
    dataType: 'u8' | 'u16';
    description: string;
}

export const KNOWN_MAPS: Record<string, MapDefinition> = {
    'KFMIOP': {
        address: 0x45D3A,
        rows: 16,
        cols: 12,
        dataType: 'u16',
        description: 'Optimal Engine Torque Map',
    },
    'LAMBTS': {
        address: 0x48A4E,
        rows: 1,
        cols: 6,
        dataType: 'u8',
        description: 'Target Lambda for Component Protection',
    }
};

export interface ChecksumBlock {
    start: number;
    end: number;
    checksumAddress: number;
    description: string;
}

export const CHECKSUM_BLOCKS: ChecksumBlock[] = [
    {
        start: 0x40000,
        end: 0x4FDFF,
        checksumAddress: 0x4FE00,
        description: 'Primary Calibration Data Block'
    },
    {
        start: 0x50000,
        end: 0x5FDFF,
        checksumAddress: 0x5FE00,
        description: 'Secondary Calibration Data Block'
    }
];

export interface ChecksumStatus {
    description: string;
    existingChecksum: number;
    calculatedChecksum: number;
    isValid: boolean;
}

import { Segment, analyzeSegments, findHeuristicMaps, PotentialMap, findChecksumStructs, ChecksumBlockDefinition } from './core/binary_analysis';

export interface TunedFirmwareVersion {
    name: string;
    description: string;
    timestamp: string;
    firmwareData: string; // Base64 encoded ArrayBuffer
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
    const binary_string = atob(base64);
    const len = binary_string.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        bytes[i] = binary_string.charCodeAt(i);
    }
    return bytes.buffer;
}

export class Firmware {
    private dataView: DataView;
    private buffer: ArrayBuffer;

    constructor(arrayBuffer: ArrayBuffer) {
        if (arrayBuffer.byteLength !== EXPECTED_FIRMWARE_SIZE) {
            // Non-fatal warning, allows for different file versions.
            console.warn(`Warning: Expected firmware size is ${EXPECTED_FIRMWARE_SIZE}, but got ${arrayBuffer.byteLength}.`);
        }
        this.buffer = arrayBuffer;
        this.dataView = new DataView(arrayBuffer);
    }

    public analyze(): Segment[] {
        return analyzeSegments(this.buffer);
    }

    public findPotentialMaps(): PotentialMap[] {
        return findHeuristicMaps(this.buffer);
    }

    public autoCorrectChecksums(): ChecksumStatus[] {
        const detectedBlocks = findChecksumStructs(this.buffer);
        
        detectedBlocks.forEach(block => {
            let currentSum = 0;
            // Assuming standard 16-bit summation for ME7.5
            // The range might need adjustment based on the specific checksum type found
            // For this heuristic, we use the detected start/end but align to 2 bytes
            
            // Adjust end to be even if needed
            const end = block.end % 2 !== 0 ? block.end - 1 : block.end;
            
            for (let i = block.start; i <= end; i += 2) {
                currentSum += this.readValue(i, 'u16');
            }
            
            // Bosch checksum is a two's complement of the sum
            const calculatedChecksum = (~(currentSum & 0xFFFFFFFF) + 1) & 0xFFFFFFFF;
            
            console.log(`[Auto-Correct] Updating checksum at 0x${block.checksumAddress.toString(16)}: 0x${calculatedChecksum.toString(16)}`);
            this.writeValue(block.checksumAddress, calculatedChecksum, 'u32');
        });
        
        return this.verifyChecksums();
    }

    public getAsByteArray(): Uint8Array {
        return new Uint8Array(this.buffer);
    }

    public clone(): Firmware {
        return new Firmware(this.buffer.slice(0));
    }

    private readValue(address: number, dataType: 'u8' | 'u16' | 'u32'): number {
        // Big-Endian is the second parameter (false)
        if (dataType === 'u8') return this.dataView.getUint8(address);
        if (dataType === 'u16') return this.dataView.getUint16(address, false);
        if (dataType === 'u32') return this.dataView.getUint32(address, false);
        throw new Error(`Unsupported data type for read: ${dataType}`);
    }

    private writeValue(address: number, value: number, dataType: 'u8' | 'u16' | 'u32'): void {
        if (dataType === 'u8') {
            this.dataView.setUint8(address, value);
        } else if (dataType === 'u16') {
            this.dataView.setUint16(address, value, false);
        } else if (dataType === 'u32') {
            this.dataView.setUint32(address, value, false);
        } else {
            throw new Error(`Unsupported data type for write: ${dataType}`);
        }
    }

    public verifyChecksums(): ChecksumStatus[] {
        return CHECKSUM_BLOCKS.map(block => {
            const existingChecksum = this.readValue(block.checksumAddress, 'u32');
            let currentSum = 0;

            for (let i = block.start; i <= block.end; i += 2) {
                currentSum += this.readValue(i, 'u16');
            }
            
            // Bosch checksum is a two's complement of the sum
            const calculatedChecksum = (~(currentSum & 0xFFFFFFFF) + 1) & 0xFFFFFFFF;

            return {
                description: block.description,
                existingChecksum,
                calculatedChecksum,
                isValid: existingChecksum === calculatedChecksum
            };
        });
    }

    public fixChecksums(): ChecksumStatus[] {
        const statuses = this.verifyChecksums();
        statuses.forEach((status, index) => {
            if (!status.isValid) {
                const block = CHECKSUM_BLOCKS[index];
                console.log(`Correcting checksum for: ${block.description}`);
                this.writeValue(block.checksumAddress, status.calculatedChecksum, 'u32');
            }
        });
        // Return a fresh verification after fixing
        return this.verifyChecksums();
    }

    public compareMap(mapName: string, otherFirmware: Firmware): boolean {
        const mapInfo = KNOWN_MAPS[mapName];
        if (!mapInfo) throw new Error(`Map ${mapName} not found.`);

        let addr = mapInfo.address;
        const sizePerValue = mapInfo.dataType === 'u8' ? 1 : 2;
        const totalSize = mapInfo.rows * mapInfo.cols * sizePerValue;

        for (let i = 0; i < totalSize; i++) {
            if (this.getAsByteArray()[addr + i] !== otherFirmware.getAsByteArray()[addr + i]) {
                return false;
            }
        }
        return true;
    }

    public modifyMap(mapName: string, percentage: number): void {
        const mapInfo = KNOWN_MAPS[mapName];
        if (!mapInfo) throw new Error(`Map ${mapName} not found.`);

        let addr = mapInfo.address;
        const modifier = 1.0 + (percentage / 100.0);
        const maxVal = mapInfo.dataType === 'u8' ? 255 : 65535;

        for (let i = 0; i < mapInfo.rows * mapInfo.cols; i++) {
            const originalValue = this.readValue(addr, mapInfo.dataType);
            let newValue = Math.round(originalValue * modifier);

            // SAFETY GATE: Clamp value to data type limits
            newValue = Math.max(0, Math.min(newValue, maxVal));

            this.writeValue(addr, newValue, mapInfo.dataType);
            addr += mapInfo.dataType === 'u8' ? 1 : 2;
        }
    }
}
