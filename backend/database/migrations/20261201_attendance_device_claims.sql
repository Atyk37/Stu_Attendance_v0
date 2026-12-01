USE attendance_system;

CREATE TABLE IF NOT EXISTS AttendanceDeviceClaims (
    session_id INT NOT NULL,
    student_id INT NOT NULL,
    device_id_hash CHAR(64) NOT NULL,
    claimed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (session_id, student_id),
    UNIQUE KEY uq_attendance_device_session (session_id, device_id_hash),

    CONSTRAINT fk_device_claim_session
        FOREIGN KEY (session_id) REFERENCES AttendanceSessions(session_id)
        ON DELETE CASCADE,

    CONSTRAINT fk_device_claim_student
        FOREIGN KEY (student_id) REFERENCES Students(student_id)
        ON DELETE CASCADE
) ENGINE=InnoDB;
