/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// ========================================================
// J2534 CONSTANTS (SAE J2534-1)
// ========================================================

export enum J2534Protocol {
    J1850VPW = 1,
    J1850PWM = 2,
    ISO9141 = 3,
    ISO14230 = 4,
    CAN = 5,
    ISO15765 = 6,
    SCI_A_ENGINE = 7,
    SCI_A_TRANS = 8,
    SCI_B_ENGINE = 9,
    SCI_B_TRANS = 10,
}

export enum J2534Error {
    STATUS_NOERROR = 0x00,
    ERR_NOT_SUPPORTED = 0x01,
    ERR_INVALID_CHANNEL_ID = 0x02,
    ERR_INVALID_PROTOCOL_ID = 0x03,
    ERR_PLATFORM_NOT_SUPPORTED = 0x04,
    ERR_BYTE_FLOW_CONTROL = 0x05,
    ERR_NO_DEVICE_FOUND = 0x06,
    ERR_INVALID_FLAGS = 0x07,
    ERR_FAILED = 0x08,
    ERR_DEVICE_NOT_CONNECTED = 0x09,
    ERR_TIMEOUT = 0x0A,
    ERR_INVALID_MSG = 0x0B,
    ERR_INVALID_TIME_INTERVAL = 0x0C,
    ERR_EXCEEDED_LIMIT = 0x0D,
    ERR_INVALID_MSG_ID = 0x0E,
    ERR_DEVICE_IN_USE = 0x0F,
    ERR_INVALID_IOCTL_ID = 0x10,
    ERR_BUFFER_EMPTY = 0x11,
    ERR_BUFFER_FULL = 0x12,
    ERR_BUFFER_OVERFLOW = 0x13,
    ERR_PIN_INVALID = 0x14,
    ERR_CHANNEL_IN_USE = 0x15,
    ERR_MSG_PROTOCOL_ID = 0x16,
    ERR_INVALID_FILTER_ID = 0x17,
    ERR_NO_FLOW_CONTROL = 0x18,
    ERR_NOT_UNIQUE = 0x19,
    ERR_INVALID_BAUDRATE = 0x1A,
    ERR_DEVICE_NOT_OPEN = 0x1B,
}

export enum J2534Ioctl {
    GET_CONFIG = 0x01,
    SET_CONFIG = 0x02,
    READ_VBATT = 0x03,
    FIVE_BAUD_INIT = 0x04,
    FAST_INIT = 0x05,
    CLEAR_TX_BUFFER = 0x07,
    CLEAR_RX_BUFFER = 0x08,
    CLEAR_PERIODIC_MSGS = 0x09,
    CLEAR_MSG_FILTERS = 0x0A,
    CLEAR_FUNCT_MSG_LOOKUP_TABLE = 0x0B,
    ADD_TO_FUNCT_MSG_LOOKUP_TABLE = 0x0C,
    DELETE_FROM_FUNCT_MSG_LOOKUP_TABLE = 0x0D,
    READ_PROG_VOLTAGE = 0x0E,
}

export enum J2534FilterType {
    PASS_FILTER = 1,
    BLOCK_FILTER = 2,
    FLOW_CONTROL_FILTER = 3,
}

export interface PassThruMsg {
    ProtocolID: number;
    RxStatus: number;
    TxFlags: number;
    Timestamp: number;
    DataSize: number;
    ExtraDataIndex: number;
    Data: Uint8Array;
}

export interface J2534Device {
    name: string;
    vendor: string;
    version: string;
    deviceId?: number; // Assigned after opening
}

// ========================================================
// J2534 INTERFACE DEFINITION
// ========================================================

export interface IJ2534 {
    PassThruScan(): Promise<J2534Device[]>; // Scan for available devices
    PassThruOpen(deviceName: string): Promise<number>; // Returns DeviceID
    PassThruClose(deviceId: number): Promise<void>;
    PassThruConnect(deviceId: number, protocolId: number, flags: number, baudRate: number): Promise<number>; // Returns ChannelID
    PassThruDisconnect(channelId: number): Promise<void>;
    PassThruReadMsgs(channelId: number, numMsgs: number, timeoutMs: number): Promise<PassThruMsg[]>;
    PassThruWriteMsgs(channelId: number, msgs: PassThruMsg[], timeoutMs: number): Promise<void>;
    PassThruStartPeriodicMsg(channelId: number, msg: PassThruMsg, msgId: number, timeInterval: number): Promise<number>; // Returns MsgID
    PassThruStopPeriodicMsg(channelId: number, msgId: number): Promise<void>;
    PassThruStartMsgFilter(channelId: number, filterType: number, maskMsg: PassThruMsg, patternMsg: PassThruMsg, flowControlMsg: PassThruMsg | null): Promise<number>; // Returns FilterID
    PassThruStopMsgFilter(channelId: number, filterId: number): Promise<void>;
    PassThruSetProgrammingVoltage(deviceId: number, pinNumber: number, voltage: number): Promise<void>;
    PassThruReadVersion(deviceId: number): Promise<{ firmwareVersion: string, dllVersion: string, apiVersion: string }>;
    PassThruGetLastError(): Promise<string>;
    PassThruIoctl(channelId: number, ioctlID: number, input: any, output: any): Promise<void>;
}

// ========================================================
// MOCK IMPLEMENTATION (BROWSER SIMULATION)
// ========================================================

export class MockJ2534 implements IJ2534 {
    private connectedDevices: Set<number> = new Set();
    private openChannels: Map<number, { protocol: number, baud: number }> = new Map();
    private nextDeviceId = 1;
    private nextChannelId = 1;

    async PassThruScan(): Promise<J2534Device[]> {
        console.log(`[J2534] Scanning for devices...`);
        // Simulate a delay
        await new Promise(r => setTimeout(r, 500));
        return [
            { name: "Mock OpenPort 2.0", vendor: "Tactrix", version: "1.0.0" },
            { name: "Mock Mongoose Pro", vendor: "DrewTech", version: "2.1.0" },
            { name: "Mock Scanmatik 2 Pro", vendor: "Scanmatik", version: "2.21.21" }
        ];
    }

    async PassThruOpen(deviceName: string): Promise<number> {
        console.log(`[J2534] Opening device: ${deviceName}`);
        const id = this.nextDeviceId++;
        this.connectedDevices.add(id);
        return id;
    }

    async PassThruClose(deviceId: number): Promise<void> {
        console.log(`[J2534] Closing device: ${deviceId}`);
        if (!this.connectedDevices.has(deviceId)) {
            throw new Error(`Device ${deviceId} not open`);
        }
        this.connectedDevices.delete(deviceId);
    }

    async PassThruConnect(deviceId: number, protocolId: number, flags: number, baudRate: number): Promise<number> {
        console.log(`[J2534] Connecting dev=${deviceId} proto=${protocolId} baud=${baudRate}`);
        if (!this.connectedDevices.has(deviceId)) {
            throw new Error(`Device ${deviceId} not open`);
        }
        const id = this.nextChannelId++;
        this.openChannels.set(id, { protocol: protocolId, baud: baudRate });
        return id;
    }

    async PassThruDisconnect(channelId: number): Promise<void> {
        console.log(`[J2534] Disconnecting channel=${channelId}`);
        if (!this.openChannels.has(channelId)) {
            throw new Error(`Channel ${channelId} not open`);
        }
        this.openChannels.delete(channelId);
    }

    async PassThruReadMsgs(channelId: number, numMsgs: number, timeoutMs: number): Promise<PassThruMsg[]> {
        // console.log(`[J2534] Reading ${numMsgs} msgs from channel=${channelId}`);
        // In a real simulation, this would return data from a virtual ECU.
        // For now, return empty after a short delay to simulate timeout or no data.
        await new Promise(r => setTimeout(r, 100)); 
        return [];
    }

    async PassThruWriteMsgs(channelId: number, msgs: PassThruMsg[], timeoutMs: number): Promise<void> {
        console.log(`[J2534] Writing ${msgs.length} msgs to channel=${channelId}`);
        msgs.forEach(msg => {
            console.log(`[TX] ${Array.from(msg.Data).map(b => b.toString(16).padStart(2, '0')).join(' ')}`);
        });
    }

    async PassThruStartPeriodicMsg(channelId: number, msg: PassThruMsg, msgId: number, timeInterval: number): Promise<number> {
        console.log(`[J2534] Start Periodic Msg channel=${channelId} interval=${timeInterval}`);
        return 1; 
    }

    async PassThruStopPeriodicMsg(channelId: number, msgId: number): Promise<void> {
        console.log(`[J2534] Stop Periodic Msg id=${msgId}`);
    }

    async PassThruStartMsgFilter(channelId: number, filterType: number, maskMsg: PassThruMsg, patternMsg: PassThruMsg, flowControlMsg: PassThruMsg | null): Promise<number> {
        console.log(`[J2534] Start Filter channel=${channelId} type=${filterType}`);
        return 1;
    }

    async PassThruStopMsgFilter(channelId: number, filterId: number): Promise<void> {
        console.log(`[J2534] Stop Filter id=${filterId}`);
    }

    async PassThruSetProgrammingVoltage(deviceId: number, pinNumber: number, voltage: number): Promise<void> {
        console.log(`[J2534] Set Vpp dev=${deviceId} pin=${pinNumber} volts=${voltage}`);
    }

    async PassThruReadVersion(deviceId: number): Promise<{ firmwareVersion: string; dllVersion: string; apiVersion: string; }> {
        return {
            firmwareVersion: "1.0.0-MOCK",
            dllVersion: "1.0.0-TS",
            apiVersion: "04.04"
        };
    }

    async PassThruGetLastError(): Promise<string> {
        return "No Error";
    }

    async PassThruIoctl(channelId: number, ioctlID: number, input: any, output: any): Promise<void> {
        console.log(`[J2534] IOCTL channel=${channelId} id=${ioctlID}`);
        if (ioctlID === J2534Ioctl.READ_VBATT) {
            // Simulate reading battery voltage
            return 12500 as any; // 12.5V in mV
        }
    }
}
